// Lógica compartida para autenticarse en USCO a la mano con las credenciales
// del propio estudiante y leer sus datos (nombre, identificación, programa).
// La usan tanto la versión de terminal (mis-datos.mjs) como la página local
// (servidor-local.mjs). No guarda ni registra la contraseña.

const BASE = 'https://gaitana.usco.edu.co/usco_a_la_mano';
const CLIENTE = 'angularapp:12345'; // credencial pública del cliente, visible en la app

export function decodificarToken(jwt) {
  const base = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(base, 'base64').toString('utf8'));
}

// Busca en un objeto (o arreglo anidado) los valores cuyas claves casen con re.
export function buscar(obj, re) {
  const salida = {};
  const visitar = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (re.test(k) && (typeof v === 'string' || typeof v === 'number')) salida[k] ??= v;
      else if (v && typeof v === 'object') visitar(v);
    }
  };
  visitar(obj);
  return salida;
}

export async function login(usuario, contrasena) {
  const r = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(CLIENTE).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'password', username: usuario, password: contrasena }),
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(cuerpo.error_description || cuerpo.error || `HTTP ${r.status}`);
  if (!cuerpo.access_token) throw new Error('La respuesta no trajo token de acceso.');
  return cuerpo.access_token;
}

const vacio = (x) => x == null || (Array.isArray(x) && !x.length) ||
  (typeof x === 'object' && !Object.keys(x).length);

const ENDPOINTS = (codigo) => [
  `${BASE}/persona/obtener-persona-codigo/${codigo}`,
  `${BASE}/estudiante/estudiante-get/${codigo}`,
  `${BASE}/estudiante/carnet-estamento/${codigo}`,
];

export async function miRegistro(token, codigo) {
  const registros = {};
  for (const url of ENDPOINTS(codigo)) {
    try {
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token, 'Content-type': 'application/json' } });
      if (!r.ok) continue;
      const cuerpo = await r.json().catch(() => null);
      if (!vacio(cuerpo)) registros[url.replace(`${BASE}/`, '')] = cuerpo;
    } catch { /* se intenta el siguiente */ }
  }
  return registros;
}

// Elige el primer valor "parecido a número de documento" (varios dígitos).
function primerNumero(obj, claves) {
  for (const [k, v] of Object.entries(obj))
    if (claves.test(k) && /^\d{5,}$/.test(String(v))) return String(v);
  return null;
}

// Convierte token + registros en un objeto normalizado y legible.
export function normalizar(token, registros) {
  const todo = { token, ...registros };
  const ident = buscar(todo, /identific|document|cedula/i);
  const programa = buscar(todo, /programa|uaa/i);
  const persona = buscar(todo, /nombre|apellido|email|correo/i);

  const nombre = [token.personaNombre ?? persona.nombre, token.personaApellido ?? persona.apellido]
    .filter(Boolean).join(' ').trim() || null;
  const numero = primerNumero(ident, /identificacion|cedula|documento/i) ||
    primerNumero(persona, /identificacion/i);
  const tipoDoc = typeof ident.documento === 'string' ? ident.documento : 'Doc.';
  const correo = token.personaEmail || persona.emailInterno || persona.emailPersonal || null;
  const codigoMatricula = (correo?.match(/\d{6,}/) || [])[0] || String(token.personaCodigo ?? '') || null;

  // Primer registro "plano" (el de persona suele venir como [ {...} ]).
  let registro = {};
  const buscarPlano = (o) => {
    if (Array.isArray(o)) o.forEach(buscarPlano);
    else if (o && typeof o === 'object') {
      if (Object.values(o).some((v) => typeof v !== 'object') && !Object.keys(registro).length) registro = o;
    }
  };
  Object.values(registros).forEach(buscarPlano);

  return {
    nombre,
    codigoMatricula,
    identificacion: numero ? `${tipoDoc} ${numero}` : null,
    programa: programa.uaaNombre || Object.values(programa)[0] || null,
    correo,
    registro,
    fuentes: Object.keys(registros),
    ficha: registros,
    token,
  };
}

const GENERO = { M: 'Masculino', F: 'Femenino' };

// Lista de campos etiquetados para mostrar en la tarjeta, a partir del registro.
export function detalles(d) {
  const r = d.registro || {};
  const items = [
    ['Nombre', d.nombre],
    ['Código', d.codigoMatricula],
    ['Identificación', d.identificacion],
    ['Programa', d.programa],
    ['RH', r.grupoSanguineo],
    ['Género', GENERO[r.genero] || r.genero],
    ['Fecha de nacimiento', r.fechaNacimiento],
    ['Edad', r.edad != null ? `${r.edad} años` : null],
    ['Expedición del documento', r.fechaExpedicionDocumento],
    ['Correo institucional', d.correo],
    ['Correo personal', r.emailPersonal],
  ];
  return items.filter(([, v]) => v != null && v !== '');
}

// Todo junto: login + registros + normalización.
export async function consultarDatos(usuario, contrasena) {
  const token = decodificarToken(await login(usuario, contrasena));
  const registros = await miRegistro(token, token.personaCodigo);
  return normalizar(token, registros);
}
