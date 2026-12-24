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

const ENDPOINTS = (codigo, periodo) => [
  `${BASE}/persona/obtener-persona-codigo/${codigo}`,
  `${BASE}/estudiante/estudiante-get/${codigo}`,
  `${BASE}/estudiante/carnet-estamento/${codigo}`,
  `${BASE}/academico/obtener-ficha-academica-registro/${codigo}`,
  `${BASE}/academico/obtener-puntaje-ponderado/${codigo}`,
  `${BASE}/academico/obtener-plan-academico/${codigo}`,
  `${BASE}/academico/obtener-historial/${codigo}`,
  `${BASE}/academico/historial/${codigo}`,
  ...(periodo ? [
    `${BASE}/academico/obtener-ficha-academica/${codigo}/${periodo}`,
    `${BASE}/academico/obtener-matricula-actual/${codigo}/${periodo}/1`,
  ] : []),
];

async function pedirJson(url, accessToken) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + accessToken, 'Content-type': 'application/json' } });
  if (!r.ok) return undefined;
  return r.json().catch(() => undefined);
}

// Periodo académico vigente (p. ej. "20262"), para los endpoints que lo piden.
async function periodoActual(accessToken) {
  try {
    const c = await pedirJson(`${BASE}/academico/obtener-periodo-actual`, accessToken);
    const m = JSON.stringify(c ?? '').match(/20\d{3}[A-Za-z]?/);
    return m ? m[0] : null;
  } catch { return null; }
}

// Primer objeto "plano" dentro de un valor (los endpoints suelen devolver [ {...} ]).
function primerPlano(valor) {
  let r = null;
  const visitar = (o) => {
    if (r) return;
    if (Array.isArray(o)) o.forEach(visitar);
    else if (o && typeof o === 'object' &&
      Object.values(o).some((v) => v == null || typeof v !== 'object')) r = o;
  };
  visitar(valor);
  return r;
}

export async function miRegistro(accessToken, codigo) {
  const periodo = await periodoActual(accessToken);
  const registros = {};
  for (const url of ENDPOINTS(codigo, periodo)) {
    try {
      const cuerpo = await pedirJson(url, accessToken);
      if (!vacio(cuerpo)) registros[url.replace(`${BASE}/`, '')] = cuerpo;
    } catch { /* se intenta el siguiente */ }
  }
  return { registros, periodo };
}

// Elige el primer valor "parecido a número de documento" (varios dígitos).
function primerNumero(obj, claves) {
  for (const [k, v] of Object.entries(obj))
    if (claves.test(k) && /^\d{5,}$/.test(String(v))) return String(v);
  return null;
}

// Convierte token + registros en un objeto normalizado y legible.
export function normalizar(token, registros, periodo = null) {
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

  // Registro de persona (identificación, RH, etc.) y ficha académica (créditos,
  // puntaje, plan…), cada uno del endpoint que corresponde.
  const porEndpoint = (re) => {
    for (const [k, v] of Object.entries(registros)) if (re.test(k)) { const p = primerPlano(v); if (p) return p; }
    return {};
  };
  const registro = porEndpoint(/persona|estudiante|carnet/) || {};
  const academico = {};
  for (const [k, v] of Object.entries(registros))
    if (/academic|ficha|puntaje|plan/.test(k)) Object.assign(academico, primerPlano(v) || {});

  return {
    nombre,
    codigoMatricula,
    identificacion: numero ? `${tipoDoc} ${numero}` : null,
    programa: programa.uaaNombre || Object.values(programa)[0] || null,
    periodo,
    correo,
    registro,
    academico,
    fuentes: Object.keys(registros),
    ficha: registros,
    token,
  };
}

const GENERO = { M: 'Masculino', F: 'Femenino' };

// Primer valor escalar de un objeto cuya clave case con re.
function campo(obj, re) {
  for (const [k, v] of Object.entries(obj || {}))
    if (re.test(k) && (typeof v === 'string' || typeof v === 'number')) return v;
  return null;
}
const par = (a, b) => (a != null && b != null ? `${a} de ${b}` : a ?? b);

// Lista de campos etiquetados para mostrar en la tarjeta.
export function detalles(d) {
  const r = d.registro || {};
  const a = d.academico || {};
  const items = [
    ['Nombre', d.nombre],
    ['Código', d.codigoMatricula],
    ['Identificación', d.identificacion],
    ['Programa', d.programa],
    ['Sede', campo(a, /sede/i)],
    ['Plan', campo(a, /^plan|codigoplan|plannombre|planestudio/i)],
    ['Periodo', d.periodo || campo(a, /periodo/i)],
    ['Créditos aprobados', par(campo(a, /creditosaprob|aprobados/i), campo(a, /creditostotal|creditosplan|creditosprograma/i))],
    ['Créditos matriculados', campo(a, /creditosmatric|matriculados/i)],
    ['Puntaje', campo(a, /puntaje|promedioponderado|promedio/i)],
    ['RH', r.grupoSanguineo],
    ['Género', GENERO[r.genero] || r.genero],
    ['Fecha de nacimiento', r.fechaNacimiento],
    ['Edad', r.edad != null ? `${r.edad} años` : null],
    ['Correo institucional', d.correo],
    ['Correo personal', r.emailPersonal],
  ];
  return items.filter(([, v]) => v != null && v !== '');
}

// Trae la foto del propio estudiante (requiere el token). Devuelve
// { buffer, tipo } o null si no hay foto. Consulta solo tu propio código.
export async function obtenerFoto(accessToken, usuario, codigo) {
  for (const url of [
    `${BASE}/foto/obtener-foto/${usuario}/${codigo}`,
    `${BASE}/foto/obtener-foto-antigua/${usuario}/${codigo}`,
  ]) {
    try {
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + accessToken } });
      if (!r.ok) continue;
      const buffer = Buffer.from(await r.arrayBuffer());
      // Debe ser una imagen de verdad: si no, se devuelve null para usar el avatar.
      const esPNG = buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50;
      const esJPG = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
      const esGIF = buffer.length > 3 && buffer[0] === 0x47 && buffer[1] === 0x49;
      if (!esPNG && !esJPG && !esGIF) continue;
      return { buffer, tipo: esPNG ? 'image/png' : esGIF ? 'image/gif' : 'image/jpeg' };
    } catch { /* se intenta el siguiente */ }
  }
  return null;
}

// Todo junto: login + registros + normalización. Incluye el token de acceso
// (para traer la foto); no se persiste en ningún lado.
export async function consultarDatos(usuario, contrasena) {
  const accessToken = await login(usuario, contrasena);
  const token = decodificarToken(accessToken);
  const { registros, periodo } = await miRegistro(accessToken, token.personaCodigo);
  return { ...normalizar(token, registros, periodo), accessToken };
}
