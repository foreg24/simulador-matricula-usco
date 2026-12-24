import test from 'node:test';
import assert from 'node:assert/strict';
import { extraerSemestres } from '../tools/scrape-pensum.mjs';
import { fusionar } from '../tools/build-pensum.mjs';

// Fragmento con la misma forma que las páginas de pregrado de usco.edu.co:
// cada semestre es un <details><summary>N Semestre</summary><ul><li>...</li></ul>,
// y antes va una lista de perfil ocupacional que NO debe colarse.
const HTML = `
  <h3>Perfil ocupacional</h3>
  <ul><li>Analista de sistemas</li><li>Líder de proyectos</li></ul>
  <h3>Plan de Estudios</h3>
  <details><summary>I Semestre</summary><ul>
    <li>Fundamentos de matem&aacute;ticas</li>
    <li>Algor&iacute;tmica para programaci&oacute;n I</li>
  </ul></details>
  <details><summary>II Semestre</summary><ul>
    <li>C&aacute;lculo diferencial</li>
  </ul></details>
  <footer><ul><li>Notificaciones Judiciales</li><li>Mapa del Sitio</li></ul></footer>`;

test('el scraper arma los semestres y decodifica tildes', () => {
  const s = extraerSemestres(HTML);
  assert.deepEqual(s, [
    ['Fundamentos de matemáticas', 'Algorítmica para programación I'],
    ['Cálculo diferencial'],
  ]);
});

test('el scraper ignora listas fuera del plan y el pie de página', () => {
  const planas = extraerSemestres(HTML).flat();
  assert.ok(!planas.includes('Analista de sistemas'));
  assert.ok(!planas.includes('Notificaciones Judiciales'));
});

test('sin un plan de estudios devuelve vacío', () => {
  assert.deepEqual(extraerSemestres('<p>Página sin plan</p>'), []);
});

test('al fusionar, los oficiales mandan y los demás se refrescan del scraper', () => {
  const base = [
    { id: 'ingenieria-de-software', nombre: 'Ingeniería de Software', semestres: [['vieja']] },
    { id: 'economia', nombre: 'Economía', semestres: [['Vieja materia']] },
  ];
  const scraped = [
    { id: 'economia', nombre: 'Economia', semestres: [['Microeconomía']] },
    { id: 'derecho', nombre: 'Derecho', semestres: [['Teoría del Estado']] },
  ];
  const oficial = [
    { id: 'ingenieria-de-software', nombre: 'Ingeniería de Software', oficial: true,
      semestres: [[{ nombre: 'Algoritmia', creditos: 3 }]] },
  ];
  const r = fusionar(base, scraped, oficial);
  const soft = r.find((p) => p.id === 'ingenieria-de-software');
  assert.equal(soft.oficial, true);
  assert.equal(soft.semestres[0][0].nombre, 'Algoritmia');
  assert.deepEqual(r.find((p) => p.id === 'economia').semestres, [['Microeconomía']]);
  assert.ok(r.some((p) => p.id === 'derecho'), 'agrega programas nuevos del scraper');
});

test('al fusionar conserva el nombre con tildes cuando solo cambia el acento', () => {
  const base = [{ id: 'x', nombre: 'X', semestres: [['Cálculo diferencial']] }];
  const scraped = [{ id: 'x', nombre: 'X', semestres: [['Calculo diferencial']] }];
  assert.deepEqual(fusionar(base, scraped, [])[0].semestres, [['Cálculo diferencial']]);
});
