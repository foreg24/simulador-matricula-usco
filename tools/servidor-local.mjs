// Página LOCAL (localhost) para el scraper autenticado de tus propios datos.
//
// Levanta un servidor en tu computador con un formulario. Tú escribes tu
// usuario y contraseña de la USCO, el servidor hace el login OAuth y te muestra
// tu nombre, identificación y programa en una tarjeta.
//
//  ┌─ IMPORTANTE ─────────────────────────────────────────────────────────┐
//  │ Esto corre SOLO en tu computador (http://localhost). NO lo publiques  │
//  │ en Vercel ni en ningún sitio de internet: una página pública que pida │
//  │ contraseñas de la USCO recogería las de otras personas. Es una demo   │
//  │ local, para tu propia cuenta. La contraseña no se guarda ni se        │
//  │ registra: viaja de tu navegador a este servidor local y de ahí al     │
//  │ /oauth/token de la USCO, igual que la app oficial.                    │
//  └───────────────────────────────────────────────────────────────────────┘
//
// Uso:  node tools/servidor-local.mjs      (luego abre http://localhost:4610)

import { createServer } from 'node:http';
import { consultarDatos, detalles } from './usco-datos.mjs';

const PUERTO = 4610;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ESTILO = `
  :root { --vino:#8F141B; --crema:#DFD4A6; --gris:#4D626C; }
  * { box-sizing:border-box; } body { margin:0; font-family:system-ui,Segoe UI,Arial,sans-serif;
    background:#f0f4f9; color:#1e262b; display:grid; place-items:center; min-height:100vh; padding:20px; }
  .tarjeta { background:#fff; width:min(440px,100%); border-radius:16px; overflow:hidden;
    box-shadow:0 12px 30px rgba(0,0,0,.12); }
  .cabecera { background:var(--vino); color:#fff; padding:20px 24px; }
  .cabecera h1 { margin:0; font-size:1.15rem; } .cabecera p { margin:4px 0 0; opacity:.85; font-size:.85rem; }
  form, .cuerpo { padding:24px; display:grid; gap:14px; }
  label { font-size:.85rem; font-weight:600; color:var(--gris); display:grid; gap:6px; }
  input { padding:11px 12px; border:1px solid #cdd6db; border-radius:10px; font-size:1rem; }
  button { background:var(--vino); color:#fff; border:0; padding:12px; border-radius:10px;
    font-size:1rem; font-weight:600; cursor:pointer; } button:hover { filter:brightness(1.08); }
  .aviso { background:#fff8e1; border-left:4px solid #e65100; color:#7a4f00; padding:10px 12px;
    border-radius:8px; font-size:.8rem; line-height:1.4; }
  .dato { display:flex; justify-content:space-between; gap:12px; padding:11px 0; border-bottom:1px dashed #e2e8f0; }
  .dato:last-child { border-bottom:0; } .dato b { color:var(--gris); font-weight:600; }
  .dato span { text-align:right; font-weight:600; }
  .error { background:#fdecea; border-left:4px solid var(--vino); color:#8F141B; padding:12px; border-radius:8px; }
  a.volver { color:var(--vino); font-size:.9rem; text-decoration:none; } a.volver:hover { text-decoration:underline; }`;

const pagina = (titulo, dentro) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
  <style>${ESTILO}</style></head><body><div class="tarjeta">${dentro}</div></body></html>`;

const formulario = (error = '') => pagina('Mis datos · USCO', `
  <div class="cabecera"><h1>Consulta de mis datos</h1>
    <p>Scraping autenticado · USCO a la mano</p></div>
  <form method="post" action="/consultar">
    <div class="aviso">Herramienta local. Entra con <b>tu</b> cuenta de la USCO; la contraseña no se guarda
      y va solo a los servidores de la universidad.</div>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <label>Usuario USCO<input name="usuario" autocomplete="username" required autofocus></label>
    <label>Contraseña<input name="contrasena" type="password" autocomplete="current-password" required></label>
    <button type="submit">Consultar mis datos</button>
  </form>`);

const resultado = (d) => pagina('Mis datos · USCO', `
  <div class="cabecera"><h1>${esc(d.nombre) || 'Estudiante'}</h1>
    <p>Datos traídos de la API oficial de la USCO</p></div>
  <div class="cuerpo">
    ${detalles(d).map(([etq, val]) =>
      `<div class="dato"><b>${esc(etq)}</b><span>${esc(val)}</span></div>`).join('')}
    <a class="volver" href="/">← Consultar otra vez</a>
  </div>`);

function leerCuerpo(req) {
  return new Promise((r) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 1e5) req.destroy(); });
    req.on('end', () => r(Object.fromEntries(new URLSearchParams(s))));
  });
}

const servidor = createServer(async (req, res) => {
  const enviar = (html, code = 200) =>
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  try {
    if (req.method === 'GET' && req.url === '/') return enviar(formulario());
    if (req.method === 'POST' && req.url === '/consultar') {
      const { usuario, contrasena } = await leerCuerpo(req);
      if (!usuario || !contrasena) return enviar(formulario('Escribe usuario y contraseña.'), 400);
      try {
        const d = await consultarDatos(usuario, contrasena);
        return enviar(resultado(d));
      } catch (e) {
        return enviar(formulario(`No se pudo iniciar sesión: ${e.message}`), 401);
      }
    }
    enviar(formulario('Página no encontrada.'), 404);
  } catch (e) {
    enviar(formulario(`Error: ${e.message}`), 500);
  }
});

// Solo escucha en el propio computador (127.0.0.1), nunca expuesto a la red.
servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`\n  Página local lista:  http://localhost:${PUERTO}\n`);
  console.log('  Ábrela en tu navegador, entra con tu cuenta de la USCO y verás tus datos.');
  console.log('  Para cerrar el servidor: Ctrl + C.  (No publiques esto en internet.)\n');
});
