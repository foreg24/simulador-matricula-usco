// Scraper autenticado de TUS PROPIOS datos en USCO a la mano (versión terminal).
//
// Inicia sesión con TU usuario y contraseña de la USCO y muestra tu nombre, tu
// identificación y tu programa, leídos de la API oficial. La lógica está en
// usco-datos.mjs; aquí solo se piden las credenciales y se imprime.
//
//  PRIVACIDAD: corre solo en tu computador; la contraseña se pide al momento,
//  NO se guarda, NO se imprime y NO se sube: va solo al /oauth/token de la USCO.
//  Consulta únicamente TU propio código. No es una página pública.
//
// Uso:
//   node tools/mis-datos.mjs
//   USCO_USUARIO=... USCO_CONTRASENA=... node tools/mis-datos.mjs

import { createInterface } from 'node:readline';
import { stdin, stdout, env, exit } from 'node:process';
import { fileURLToPath } from 'node:url';
import { consultarDatos } from './usco-datos.mjs';

function preguntar(texto) {
  const rl = createInterface({ input: stdin, output: stdout });
  return new Promise((r) => rl.question(texto, (v) => { rl.close(); r(v.trim()); }));
}

function preguntarOculto(texto) {
  return new Promise((r) => {
    const rl = createInterface({ input: stdin, output: stdout });
    rl._writeToOutput = (s) => { if (s.includes(texto)) stdout.write(texto); };
    rl.question(texto, (v) => { rl.close(); stdout.write('\n'); r(v); });
  });
}

async function principal() {
  const usuario = env.USCO_USUARIO || await preguntar('Usuario USCO: ');
  const contrasena = env.USCO_CONTRASENA || await preguntarOculto('Contraseña (no se mostrará): ');
  if (!usuario || !contrasena) throw new Error('Faltó el usuario o la contraseña.');

  stdout.write('\nIniciando sesión en la USCO...\n');
  const d = await consultarDatos(usuario, contrasena);

  const linea = (etq, val) => console.log(`  ${etq.padEnd(16)} ${val ?? '(no disponible)'}`);
  console.log('\n════════ TUS DATOS (USCO a la mano) ════════');
  linea('Nombre', d.nombre);
  linea('Código', d.codigoMatricula);
  linea('Identificación', d.identificacion);
  linea('Programa', d.programa);
  linea('Correo', d.correo);
  console.log('════════════════════════════════════════════\n');
  console.log('Endpoints que respondieron:', d.fuentes.length ? d.fuentes.join(', ') : 'ninguno (solo el token)');
  // El volcado crudo (incluye datos personales) solo con --debug, para no
  // mostrar la cédula en pantalla sin querer.
  if (process.argv.includes('--debug')) {
    console.log('\nRespuestas de la API (--debug):');
    console.log(JSON.stringify(d.ficha, null, 2));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  principal().catch((e) => { console.error('\n✗', e.message); exit(1); });
