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
import { readFile } from 'node:fs/promises';
import { dirname, resolve, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consultarDatos, detalles, obtenerFoto } from './usco-datos.mjs';

let fotoCache = null; // última foto traída (solo en memoria, de tu propia cuenta)
let datosCache = null; // lista de datos scrapeados, para el popup "Ver todos mis datos"

const PUERTO = 4610;
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const pensum = JSON.parse(await readFile(resolve(RAIZ, 'data/pensum.json'), 'utf8'));
const normal = (s) => String(s).normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();

// Convierte el nombre de programa de la API (p. ej. "NEIVA - INGENIERÍA DE
// SOFTWARE") en el id del pensum ("ingenieria-de-software"), para prellenar.
function programaId(nombrePrograma) {
  if (!nombrePrograma) return '';
  const limpio = normal(nombrePrograma.replace(/^[^-]*-\s*/, '')); // quita "CIUDAD - "
  const p = pensum.find((x) => normal(x.nombre) === limpio) ||
    pensum.find((x) => limpio.includes(normal(x.nombre)) || normal(x.nombre).includes(limpio));
  return p ? p.id : '';
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon',
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ESTILO = `
  :root { --vino:#8F141B; --vino2:#6f0f15; --gris:#4D626C; }
  * { box-sizing:border-box; } body { margin:0; font-family:system-ui,'Segoe UI',Arial,sans-serif; color:#1e262b; }
  .split { display:flex; min-height:100vh; }
  .panel-izq { flex:1.1; background:var(--vino); color:#fff; padding:48px 56px;
    display:flex; flex-direction:column; justify-content:center; }
  .marca { display:flex; align-items:center; gap:14px; margin-bottom:34px; }
  .marca .chip { background:#fff; border-radius:10px; padding:8px 14px; display:inline-flex; }
  .marca img { height:40px; display:block; }
  .panel-izq h1 { font-size:1.95rem; margin:0 0 10px; letter-spacing:-.01em; }
  .panel-izq .lead { opacity:.9; margin:0 0 26px; max-width:48ch; line-height:1.55; }
  .punto { display:flex; gap:14px; margin:16px 0; max-width:54ch; }
  .punto .ic { font-size:1.25rem; flex:none; }
  .punto h3 { margin:0 0 3px; font-size:1.02rem; }
  .punto p { margin:0; opacity:.85; font-size:.9rem; line-height:1.45; }
  .panel-der { flex:1; background:#eef1f3; display:grid; place-items:center; padding:24px; }
  .card { background:#fff; width:min(420px,100%); border-radius:14px; overflow:hidden; box-shadow:0 12px 30px rgba(0,0,0,.12); }
  .card-head { background:var(--vino); color:#fff; padding:20px 26px; }
  .card-head h2 { margin:0; font-size:1.25rem; } .card-head p { margin:5px 0 0; opacity:.85; font-size:.85rem; }
  .card-body { padding:26px; display:grid; gap:15px; }
  .campo { display:grid; gap:6px; } .campo label { font-size:.82rem; font-weight:600; color:var(--gris); }
  .campo input, .campo select { padding:11px 12px; border:1px solid #cdd6db; border-radius:9px; font-size:1rem; width:100%; }
  .pass { position:relative; } .pass input { padding-right:40px; }
  .pass button { position:absolute; right:6px; top:50%; transform:translateY(-50%); background:none; border:0;
    cursor:pointer; color:var(--gris); font-size:1.15rem; padding:4px 8px; }
  .btn-entrar { background:var(--vino); color:#fff; border:0; padding:12px; border-radius:9px;
    font-size:1rem; font-weight:600; cursor:pointer; } .btn-entrar:hover { background:var(--vino2); }
  .aviso { background:#fff8e1; border-left:4px solid #e65100; color:#7a4f00; padding:10px 12px;
    border-radius:8px; font-size:.78rem; line-height:1.4; }
  .error { background:#fdecea; border-left:4px solid var(--vino); color:#8F141B; padding:11px; border-radius:8px; font-size:.88rem; }
  .pie { text-align:center; color:#8a97a0; font-size:.78rem; margin-top:2px; }
  @media (max-width:860px){ .split { flex-direction:column; } .panel-izq { padding:34px 26px; } .panel-der { padding:26px 16px; } }`;

const pagina = (titulo, dentro) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>
  <style>${ESTILO}</style></head><body>${dentro}</body></html>`;

const formulario = (error = '') => pagina('Simulador de Matrícula · USCO', `
  <div class="split">
    <section class="panel-izq">
      <div class="marca"><span class="chip"><img src="/img/logo-usco.png" alt="Universidad Surcolombiana"></span></div>
      <h1>Simulador de Matrícula</h1>
      <p class="lead">Practica tu matrícula académica con tus datos reales, antes del día oficial.
        Nada de lo que hagas aquí afecta tu matrícula real.</p>
      <div class="punto"><span class="ic">🔐</span><div><h3>Inicia con tu cuenta</h3>
        <p>Entra con tu usuario y contraseña de la USCO; se usan solo para traer tus datos.</p></div></div>
      <div class="punto"><span class="ic">📋</span><div><h3>Arma tu matrícula</h3>
        <p>Elige asignaturas y grupos, y revisa cruces de horario y créditos, como en el sistema real.</p></div></div>
      <div class="punto"><span class="ic">🧪</span><div><h3>Solo práctica</h3>
        <p>Es un simulador local y educativo; no modifica nada en los sistemas de la universidad.</p></div></div>
    </section>
    <section class="panel-der">
      <div class="card">
        <div class="card-head"><h2>Iniciar Sesión</h2><p>Ingresa tus credenciales para acceder al sistema</p></div>
        <form class="card-body" method="post" action="/consultar">
          <div class="aviso">Herramienta local. La contraseña no se guarda y va solo a los servidores de la USCO.</div>
          ${error ? `<div class="error">${esc(error)}</div>` : ''}
          <div class="campo"><label>Usuario</label>
            <input name="usuario" autocomplete="username" required autofocus placeholder="Usuario*"></div>
          <div class="campo"><label>Contraseña</label>
            <div class="pass"><input id="pass" name="contrasena" type="password" autocomplete="current-password" required placeholder="Contraseña*">
              <button type="button" id="ver" aria-label="Mostrar u ocultar contraseña">👁</button></div></div>
          <div class="campo"><label>Semestre a matricular</label>
            <select name="semestre">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}"${n === 2 ? ' selected' : ''}>Semestre ${n}</option>`).join('')}</select></div>
          <button class="btn-entrar" type="submit">Ingresar al sistema</button>
          <div class="pie">© 2026 · Simulador educativo, no oficial</div>
        </form>
      </div>
    </section>
  </div>
  <script>
    (function(){ var b=document.getElementById('ver'), p=document.getElementById('pass');
      if(b&&p) b.addEventListener('click', function(){ p.type = p.type==='password' ? 'text' : 'password'; }); })();
  </script>`);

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
    if (req.method === 'POST' && req.url === '/consultar') {
      const { usuario, contrasena, semestre } = await leerCuerpo(req);
      if (!usuario || !contrasena) return enviar(formulario('Escribe usuario y contraseña.'), 400);
      try {
        const d = await consultarDatos(usuario, contrasena);
        fotoCache = await obtenerFoto(d.accessToken, usuario, d.token.personaCodigo);
        datosCache = detalles(d);
        // El login es la sesión: se entra al simulador con los datos reales.
        const dm = Object.fromEntries(datosCache);
        const q = new URLSearchParams({
          auth: '1', nombre: d.nombre || '', codigo: d.codigoMatricula || '',
          programa: programaId(d.programa) || '', semestre: /^\d+$/.test(semestre) ? semestre : '2',
        });
        if (fotoCache) q.set('foto', '/mi-foto');
        for (const [p, etq] of [['sede', 'Sede'], ['periodo', 'Periodo'], ['aprob', 'Créditos aprobados'], ['puntaje', 'Puntaje']])
          if (dm[etq]) q.set(p, dm[etq]);
        return res.writeHead(302, { Location: `/simulador?${q}` }).end();
      } catch (e) {
        return enviar(formulario(`No se pudo iniciar sesión: ${e.message}`), 401);
      }
    }
    if (req.method === 'GET') {
      if (req.url === '/') return enviar(formulario());
      if (req.url === '/mi-foto') {
        if (!fotoCache) return enviar(formulario('Primero inicia sesión.'), 404);
        return res.writeHead(200, { 'Content-Type': fotoCache.tipo, 'Cache-Control': 'no-store' }).end(fotoCache.buffer);
      }
      if (req.url === '/mis-datos.json') {
        if (!datosCache) return res.writeHead(404, { 'Content-Type': 'application/json' }).end('null');
        return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(JSON.stringify(datosCache));
      }
      // El simulador y sus archivos, servidos localmente desde la carpeta del proyecto.
      const ruta = decodeURIComponent(req.url.split('?')[0]);
      const rel = ruta === '/simulador' ? 'index.html' : ruta.replace(/^\/+/, '');
      const abs = normalize(resolve(RAIZ, rel));
      if (!abs.startsWith(RAIZ)) return enviar(formulario('Ruta no permitida.'), 403);
      const tipo = TIPOS[extname(abs).toLowerCase()];
      if (tipo) {
        try {
          const buf = await readFile(abs);
          return res.writeHead(200, { 'Content-Type': tipo }).end(buf);
        } catch { /* cae al 404 */ }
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
