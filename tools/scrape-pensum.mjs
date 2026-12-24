// Scraper del plan de estudios de los pregrados de la Universidad Surcolombiana.
//
// Fuente: páginas PÚBLICAS de cada programa en
//   https://www.usco.edu.co/es/estudia-en-la-usco/programas-pregrado/<slug>/
// De ahí se lee la sección "Plan de Estudios", que lista los semestres
// (<summary>I Semestre</summary>, ...) y sus asignaturas (<li>...</li>).
//
// Solo se extrae información pública y NO personal: nombres de asignaturas por
// semestre. No se consulta, almacena ni expone ningún dato de personas.
//
// Uso:
//   node tools/scrape-pensum.mjs                 # todos los programas
//   node tools/scrape-pensum.mjs --only ingenieria-de-software,economia
//   node tools/scrape-pensum.mjs --limit 3       # primeros N (para probar)
//
// Salida: data/pensum.scraped.json  (array de { id, nombre, semestres:[[...]] })

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://www.usco.edu.co/es/estudia-en-la-usco/programas-pregrado';

// Slugs de los pregrados (los mismos que usa el sitio en la URL).
const PROGRAMAS = [
  'administracion-de-empresas', 'administracion-financiera',
  'administracion-turistica-y-hotelera', 'antropologia', 'biologia-aplicada',
  'ciencia-politica', 'comunicacion-social-y-periodismo', 'contaduria-publica',
  'derecho', 'economia', 'enfermeria', 'fisica', 'ingenieria-agricola',
  'ingenieria-agroindustrial', 'ingenieria-civil', 'ingenieria-de-petroleos',
  'ingenieria-de-software', 'ingenieria-electronica',
  'licenciatura-en-ciencias-naturales', 'licenciatura-en-ciencias-sociales',
  'licenciatura-en-educacion-artistica',
  'licenciatura-en-educacion-basica-con-enfasis-en-educacion-fisica',
  'licenciatura-en-educacion-infantil', 'licenciatura-en-lenguas-extranjeras',
  'licenciatura-en-literatura-y-lengua-castellana', 'licenciatura-en-matematicas',
  'matematica-aplicada', 'medicina', 'psicologia', 'tecnica-produccion-cafetera',
  'tecnica-profesional-cafe', 'tecnologia-en-desarrollo-de-software',
  'tecnologia-en-obras-civiles',
];

const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

function limpiar(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&aacute;/gi, 'á').replace(/&eacute;/gi, 'é').replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó').replace(/&uacute;/gi, 'ú').replace(/&ntilde;/gi, 'ñ')
    .replace(/&Aacute;/g, 'Á').replace(/&Eacute;/g, 'É').replace(/&Iacute;/g, 'Í')
    .replace(/&Oacute;/g, 'Ó').replace(/&Uacute;/g, 'Ú').replace(/&Ntilde;/g, 'Ñ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&rsquo;/gi, '’').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Convierte el HTML de una página de programa en semestres: [[materia, ...], ...].
// Exportada para poder probarla con un fragmento fijo, sin red.
export function extraerSemestres(html) {
  // Trabajar desde el primer "... Semestre" para ignorar listas previas
  // (perfil ocupacional, campos de acción, etc.).
  const idx = html.search(/<summary[^>]*>\s*[IVX]+\s+Semestre/i);
  if (idx === -1) return [];
  const region = html.slice(idx);

  const semestres = [];
  // Cada semestre es un <details>: se corta en su cierre para no arrastrar el pie de página.
  const re = /<summary[^>]*>\s*([IVX]+)\s+Semestre\s*<\/summary>([\s\S]*?)(?=<\/details>|<summary|$)/gi;
  let m;
  while ((m = re.exec(region))) {
    const n = ROMANOS[m[1].toLowerCase()];
    if (!n) continue;
    const materias = [...m[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
      .map((x) => limpiar(x[1]))
      .filter((t) => t && t.length > 2);
    if (materias.length) semestres[n - 1] = materias;
  }
  // Compactar posibles huecos.
  return semestres.filter(Boolean);
}

async function bajar(slug, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      return await pedir(slug);
    } catch (e) {
      if (i === intentos) throw e;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function pedir(slug) {
  const url = `${BASE}/${slug}/`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pensum-scraper)' },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

function titulo(slug) {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bDe\b/g, 'de').replace(/\bEn\b/g, 'en').replace(/\bY\b/g, 'y');
}

async function enTandas(items, n, fn) {
  const salida = [];
  for (let i = 0; i < items.length; i += n)
    salida.push(...await Promise.all(items.slice(i, i + n).map(fn)));
  return salida;
}

async function principal() {
  const args = process.argv.slice(2);
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
  const limite = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : null;
  let slugs = only ?? PROGRAMAS;
  if (limite) slugs = slugs.slice(0, limite);

  const resultados = await enTandas(slugs, 5, async (slug) => {
    try {
      const semestres = extraerSemestres(await bajar(slug));
      if (!semestres.length) { console.error(`· ${slug}: sin plan de estudios`); return null; }
      const total = semestres.reduce((s, x) => s + x.length, 0);
      console.error(`✓ ${slug}: ${semestres.length} semestres, ${total} asignaturas`);
      return { id: slug, nombre: titulo(slug), semestres };
    } catch (e) {
      console.error(`✗ ${slug}: ${e.message}`);
      return null;
    }
  });

  const ok = resultados.filter(Boolean);
  await mkdir(resolve(RAIZ, 'data'), { recursive: true });
  const dest = resolve(RAIZ, 'data/pensum.scraped.json');
  await writeFile(dest, JSON.stringify(ok, null, 2) + '\n');
  if (ok.length < slugs.length) process.exitCode = 1;
  console.error(`\n${ok.length}/${slugs.length} programas → data/pensum.scraped.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();
