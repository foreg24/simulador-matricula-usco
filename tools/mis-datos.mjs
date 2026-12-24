// Scraper autenticado de TUS PROPIOS datos en USCO a la mano.
//
// Inicia sesión con TU usuario y contraseña de la USCO —los mismos de
// https://gaitana.usco.edu.co/usco_a_la_mano— y muestra tu nombre, tu
// identificación y tu programa, leídos de la API oficial.
//
// Es una demostración de scraping autenticado: replica el login OAuth de la
// app (token Bearer) y consulta el endpoint del estudiante. Reversar un login
// y manejar el token es el "scraping de verdad", frente a leer HTML público.
//
//  ┌─ PRIVACIDAD ─────────────────────────────────────────────────────────┐
//  │ • Corre SOLO en tu computador. No es una página web.                   │
//  │ • La contraseña se pide al momento; NO se guarda, NO se imprime y      │
//  │   NO se sube a ningún lado: viaja solo al /oauth/token de la USCO,     │
//  │   igual que en la app oficial.                                         │
//  │ • Consulta únicamente TU propio código (el que viene en tu token),    │
//  │   nunca el de otra persona.                                            │
//  └───────────────────────────────────────────────────────────────────────┘
//
// Uso:
//   node tools/mis-datos.mjs
//   USCO_USUARIO=... USCO_CONTRASENA=... node tools/mis-datos.mjs   (sin preguntar)

import { createInterface } from 'node:readline';
import { stdin, stdout, env, exit } from 'node:process';
import { fileURLToPath } from 'node:url';

const BASE = 'https://gaitana.usco.edu.co/usco_a_la_mano';
const CLIENTE = 'angularapp:12345'; // credencial pública del cliente, visible en la app

function preguntar(texto) {
  const rl = createInterface({ input: stdin, output: stdout });
  return new Promise((r) => rl.question(texto, (v) => { rl.close(); r(v.trim()); }));
}

// Pide un dato ocultando lo que se escribe (para la contraseña).
function preguntarOculto(texto) {
  return new Promise((r) => {
    const rl = createInterface({ input: stdin, output: stdout });
    rl._writeToOutput = (s) => { if (s.includes(texto)) stdout.write(texto); };
    rl.question(texto, (v) => { rl.close(); stdout.write('\n'); r(v); });
  });
}

export function decodificarToken(jwt) {
  const base = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(base, 'base64').toString('utf8'));
}

// Busca en un objeto los valores cuyas claves se parezcan a lo pedido.
export function buscar(obj, re) {
  const salida = {};
  const visitar = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (re.test(k) && (typeof v === 'string' || typeof v === 'number')) salida[k] = v;
      else if (v && typeof v === 'object') visitar(v);
    }
  };
  visitar(obj);
  return salida;
}

async function login(usuario, contrasena) {
  const r = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(CLIENTE).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'password', username: usuario, password: contrasena }),
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = cuerpo.error_description || cuerpo.error || `HTTP ${r.status}`;
    throw new Error(`No se pudo iniciar sesión: ${msg}`);
  }
  if (!cuerpo.access_token) throw new Error('La respuesta no trajo token de acceso.');
  return cuerpo.access_token;
}

// La identificación y el detalle del programa están en varios endpoints; se
// prueban en orden y se junta lo que respondan. Todos consultan TU propio código.
const ENDPOINTS = (codigo) => [
  `${BASE}/persona/obtener-persona-codigo/${codigo}`,
  `${BASE}/estudiante/estudiante-get/${codigo}`,
  `${BASE}/estudiante/carnet-estamento/${codigo}`,
  `${BASE}/estudiante/carnets/${codigo}`,
];

function vacio(x) {
  return x == null || (Array.isArray(x) && x.length === 0) ||
    (typeof x === 'object' && Object.keys(x).length === 0);
}

async function miRegistro(token, codigo) {
  const registros = {};
  for (const url of ENDPOINTS(codigo)) {
    try {
      const r = await fetch(url, {
        headers: { Authorization: 'Bearer ' + token, 'Content-type': 'application/json' },
      });
      if (!r.ok) continue;
      const cuerpo = await r.json().catch(() => null);
      if (!vacio(cuerpo)) registros[url.replace(`${BASE}/`, '')] = cuerpo;
    } catch { /* se intenta el siguiente */ }
  }
  return registros;
}

async function principal() {
  const usuario = env.USCO_USUARIO || await preguntar('Usuario USCO: ');
  const contrasena = env.USCO_CONTRASENA || await preguntarOculto('Contraseña (no se mostrará): ');
  if (!usuario || !contrasena) throw new Error('Faltó el usuario o la contraseña.');

  process.stdout.write('\nIniciando sesión en la USCO...\n');
  const token = await login(usuario, contrasena);
  const t = decodificarToken(token);
  const codigo = t.personaCodigo;

  const registros = await miRegistro(token, codigo);
  const todo = { token: t, ...registros };
  const ident = buscar(todo, /identific|document|cedula|\bcc\b/i);
  const programa = buscar(todo, /programa|uaa/i);

  const linea = (etq, val) => console.log(`  ${etq.padEnd(16)} ${val ?? '(no disponible)'}`);
  console.log('\n════════ TUS DATOS (USCO a la mano) ════════');
  linea('Nombre', [t.personaNombre, t.personaApellido].filter(Boolean).join(' '));
  linea('Código', codigo);
  linea('Identificación', Object.values(ident)[0]);
  linea('Programa', Object.values(programa)[0]);
  linea('Correo', t.personaEmail);
  console.log('════════════════════════════════════════════\n');

  console.log('Campos de identificación encontrados:', ident);
  console.log('Campos de programa encontrados:', programa);
  const fuentes = Object.keys(registros);
  console.log('Endpoints que respondieron:', fuentes.length ? fuentes.join(', ') : 'ninguno (solo el token)');
  if (fuentes.length) {
    console.log('\nTu ficha (lo que devolvió la API):');
    console.log(JSON.stringify(registros, null, 2));
  } else {
    console.log('\nContenido de tu token:', JSON.stringify(t, null, 2));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  principal().catch((e) => { console.error('\n✗', e.message); exit(1); });
