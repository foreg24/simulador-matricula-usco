// Ensambla data/pensum.json, el pensum que usa la app, a partir de:
//   - data/pensum.scraped.json : asignaturas por semestre (salida del scraper,
//     información pública de usco.edu.co).
//   - data/pensum.oficial.json : programas con créditos y prerrequisitos tomados
//     del Acuerdo/microdiseño oficial (Software y Electrónica).
//   - data/pensum.json actual  : base para los nombres bonitos y como respaldo si
//     el scraper no trajo algún programa.
//
// Uso:  node tools/build-pensum.mjs
//
// Regla de fusión: los programas "oficial" mandan; en los demás, los semestres se
// toman del scraper cuando están disponibles. Si un nombre solo cambia en tildes,
// mayúsculas o puntuación, se conserva el de la base, ya corregido.

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const leer = async (rel) => JSON.parse(await readFile(resolve(RAIZ, rel), 'utf8'));

const clave = (t) => t.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();

// Nombres con tildes para los programas que agrega el scraper (el título que
// deduce del slug no las lleva).
const NOMBRES = {
  'administracion-de-empresas': 'Administración de Empresas',
};

export function fusionar(base, scraped, oficial) {
  const porId = (arr) => new Map(arr.map((p) => [p.id, p]));
  const scr = porId(scraped);
  const ofi = porId(oficial);
  const fusionado = base.map((p) => {
    if (ofi.has(p.id)) return { ...p, ...ofi.get(p.id), oficial: true };
    const s = scr.get(p.id);
    // Conservar el nombre con tildes de la base; refrescar los semestres.
    if (!s?.semestres?.length) return p;
    const corregidos = new Map(p.semestres.flat().map((n) => [clave(n), n]));
    return { ...p, semestres: s.semestres.map((l) => l.map((n) => corregidos.get(clave(n)) ?? n)) };
  });
  // Programas que el scraper trajo y la base aún no tenía.
  const idsBase = new Set(base.map((p) => p.id));
  const nuevos = scraped
    .filter((s) => !idsBase.has(s.id) && s.semestres?.length)
    .map((s) => (NOMBRES[s.id] ? { ...s, nombre: NOMBRES[s.id] } : s));
  return [...fusionado, ...nuevos]
    .map((p) => (NOMBRES[p.id] ? { ...p, nombre: NOMBRES[p.id] } : p))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

async function principal() {
  const base = await leer('data/pensum.json');
  const oficial = await leer('data/pensum.oficial.json');
  const scraped = existsSync(resolve(RAIZ, 'data/pensum.scraped.json'))
    ? await leer('data/pensum.scraped.json') : [];
  const out = fusionar(base, scraped, oficial);
  await writeFile(resolve(RAIZ, 'data/pensum.json'), JSON.stringify(out, null, 2) + '\n');
  const nuevos = out.length - base.length;
  console.error(`pensum.json: ${out.length} programas (${oficial.length} oficiales, ${nuevos} agregados por el scraper)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();
