import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asignaturasDe, asignaturasPorVer, buscarCruces, generarOferta, HORAS, MAX_CREDITOS } from '../js/horario.js';

const pensum = JSON.parse(readFileSync(new URL('../data/pensum.json', import.meta.url)));
const software = pensum.find((p) => p.id === 'ingenieria-de-software');
const electronica = pensum.find((p) => p.id === 'ingenieria-electronica');
const porVer = (...args) => asignaturasPorVer(...args).cursos.map((c) => c.nombre);

const haySolucion = (cursos, elegidos = []) => {
  if (!cursos.length) return true;
  const [curso, ...resto] = cursos;
  return curso.grupos.some((grupo) =>
    grupo.inscritos < grupo.cupo &&
    !buscarCruces(grupo, elegidos).length &&
    haySolucion(resto, [...elegidos, { curso, grupo }]));
};

test('en toda carrera y semestre se puede matricular el semestre completo', () => {
  for (const p of pensum)
    p.semestres.forEach((nombres, i) => {
      assert.ok(nombres.length, `${p.id} semestre ${i + 1} vacío`);
      const oferta = generarOferta(p, i + 1);
      const propias = oferta.filter((c) => c.semestre === i + 1);
      assert.equal(propias.length, nombres.length, `${p.id} semestre ${i + 1} incompleto`);
      assert.ok(propias.reduce((s, c) => s + c.creditos, 0) <= MAX_CREDITOS);
      assert.ok(haySolucion(propias), `${p.id} semestre ${i + 1} sin solución`);
      for (const c of oferta) for (const g of c.grupos) for (const s of g.sesiones)
        for (let h = s.ini; h < s.fin; h++) assert.ok(HORAS.includes(h), `${c.nombre} ${h}`);
    });
});

test('los planes oficiales suman sus créditos y no tienen prerrequisitos inexistentes', () => {
  for (const [p, total] of [[software, 165], [electronica, 169]]) {
    const todas = asignaturasDe(p);
    const nombres = todas.map((c) => c.nombre);
    assert.equal(todas.reduce((s, c) => s + c.creditos, 0), total);
    assert.equal(new Set(nombres).size, nombres.length);
    for (const c of todas) for (const r of c.requiere) assert.ok(nombres.includes(r), r);
  }
});

test('se puede adelantar lo que nada bloquea, y solo eso', () => {
  const segundo = porVer(software, 2);
  for (const n of ['Cálculo diferencial', 'Ecología', 'Electiva socio-humanística I', 'Deporte formativo'])
    assert.ok(segundo.includes(n), n);
  for (const n of ['Cálculo integral', 'Redes', 'Fundamentos de matemáticas', 'Inglés especializado para software'])
    assert.ok(!segundo.includes(n), n);
  assert.equal(asignaturasPorVer(software, 2).creditosAprobados, 16);
});

test('homologar inglés desbloquea el inglés especializado', () => {
  const lista = porVer(software, 2, true);
  assert.ok(lista.includes('Inglés especializado para software'));
  assert.ok(!lista.includes('Inglés II'));
  for (const c of generarOferta(software, 2, true))
    if (/socio|Ecología|especializado/.test(c.nombre)) assert.ok(c.grupos.length, c.nombre);
});

test('la oferta es estable entre recargas', () => {
  assert.deepEqual(generarOferta(pensum[0], 1), generarOferta(pensum[0], 1));
});

test('detecta cruces parciales y no los bloques seguidos', () => {
  const g = (dia, ini, fin) => ({ sesiones: [{ dia, ini, fin }] });
  const previo = [{ curso: { nombre: 'X' }, grupo: g(0, 8, 10) }];
  assert.deepEqual(buscarCruces(g(0, 9, 11), previo), [{ curso: { nombre: 'X' }, dia: 0, ini: 9, fin: 10 }]);
  assert.equal(buscarCruces(g(0, 10, 12), previo).length, 0);
  assert.equal(buscarCruces(g(1, 8, 10), previo).length, 0);
});
