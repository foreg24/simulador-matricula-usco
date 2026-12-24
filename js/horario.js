// Lógica pura del simulador: genera la oferta de grupos y detecta cruces.
// Los nombres de las asignaturas vienen del pensum; todo lo demás es de prueba.

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
// Igual que en el horario original, la franja de 12 a 1 no existe.
export const HORAS = [6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21];
export const MAX_CREDITOS = 20;

const JORNADAS = [[6, 12], [13, 18], [18, 22]];
const DOCENTES = [
  'Docente Prueba Uno', 'Docente Prueba Dos', 'Docente Prueba Tres', 'Docente Prueba Cuatro',
  'Docente Prueba Cinco', 'Docente Prueba Seis', 'Docente Prueba Siete', 'Docente Prueba Ocho',
  'Docente Prueba Nueve', 'Docente Prueba Diez', 'NN Cátedra A', 'NN Cátedra B',
];
const BLOQUES = [
  ['B-09 (Central - Aulas Uno)', 'L-09'],
  ['B-14 (Central - Laboratorios)', 'L-14'],
  ['B-16 (Central - Ingeniería)', 'A-16'],
  ['B-22 (Central - Educación)', 'A-22'],
];

// Azar con semilla: la misma carrera y semestre produce siempre la misma oferta.
function crearAzar(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const siguiente = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entero = (min, max) => min + Math.floor(siguiente() * (max - min + 1));
  return { entero, prob: (p) => siguiente() < p, elegir: (lista) => lista[entero(0, lista.length - 1)] };
}

function creditosDe(nombre) {
  if (/ingl[eé]s|deporte/i.test(nombre)) return 0;
  if (/constituci|ética|medio ambiente|introducci/i.test(nombre)) return 1;
  if (/electiva|comunicaci|dibujo|flexible/i.test(nombre)) return 2;
  if (/c[aá]lculo|f[ií]sica/i.test(nombre)) return 4;
  return 3;
}

function duracionesDe({ nombre, creditos }) {
  if (/ingl[eé]s/i.test(nombre) && creditos === 0) return [4];
  if (creditos <= 2) return [2];
  if (creditos === 3) return [3];
  return /f[ií]sica/i.test(nombre) ? [3, 2] : [2, 2];
}

const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const SIEMPRE_ABIERTAS = /socio-?human|ecolog|especializado/i;
const INSTITUCIONAL = /electiva|constituci|ética|medio ambiente|deporte|ingl[eé]s/i;

/**
 * Todas las asignaturas de un programa con créditos y prerrequisitos.
 * Los programas marcados `oficial` los traen del plan de estudios; en los demás
 * se estiman, y solo se deduce que "X II" necesita "X I".
 */
export function asignaturasDe(programa) {
  const vistas = new Set();
  const lista = programa.semestres.flatMap((asignaturas, i) => {
    const delSemestre = asignaturas.map((a) => {
      if (typeof a !== 'string') return { requiere: [], ...a, semestre: i + 1 };
      const [, base, numero] = a.match(/^(.*) ([IVX]+)$/) ?? [];
      const anterior = numero && !/electiva/i.test(a) && `${base} ${ROMANOS[ROMANOS.indexOf(numero) - 1]}`;
      return { nombre: a, creditos: creditosDe(a), requiere: vistas.has(anterior) ? [anterior] : [], semestre: i + 1 };
    });
    // Un semestre completo siempre debe caber en el tope de créditos.
    while (delSemestre.reduce((s, c) => s + c.creditos, 0) > MAX_CREDITOS)
      delSemestre.reduce((a, b) => (b.creditos > a.creditos ? b : a)).creditos--;
    asignaturas.forEach((a) => vistas.add(a.nombre ?? a));
    return delSemestre;
  });
  return lista.map((c, i) => ({ ...c, id: `SIM${String(i + 1).padStart(3, '0')}` }));
}

/**
 * Qué puede matricular quien aprobó todo hasta el semestre anterior: cualquier
 * asignatura pendiente, de cualquier semestre, cuyos prerrequisitos ya aprobó.
 */
export function asignaturasPorVer(programa, semestre, inglesHomologado = false) {
  const todas = asignaturasDe(programa);
  const esNivelIngles = (c) => /^ingl[eé]s [IVX]+$/i.test(c.nombre);
  const aprobadas = todas.filter((c) => c.semestre < semestre || (inglesHomologado && esNivelIngles(c)));
  const nombres = new Set(aprobadas.map((c) => c.nombre));
  const creditos = (l) => l.reduce((s, c) => s + c.creditos, 0);
  return {
    creditosAprobados: creditos(aprobadas),
    creditosPrograma: creditos(todas),
    cursos: todas.filter((c, i) =>
      !aprobadas.includes(c) &&
      c.requiere.every((r) => nombres.has(r)) &&
      // Sin prerrequisitos oficiales no sabemos qué se puede adelantar, salvo lo institucional.
      (programa.oficial || c.semestre === semestre ||
        (INSTITUCIONAL.test(c.nombre) && !todas.some((o, j) => j < i && o.nombre === c.nombre && o.semestre >= semestre)))),
  };
}

export const seCruzan = (a, b) => a.dia === b.dia && a.ini < b.fin && b.ini < a.fin;

/** Cruces entre un grupo y los ya matriculados: [{ curso, dia, ini, fin }] */
export function buscarCruces(grupo, matriculados) {
  const cruces = [];
  for (const m of matriculados)
    for (const a of grupo.sesiones)
      for (const b of m.grupo.sesiones)
        if (seCruzan(a, b))
          cruces.push({ curso: m.curso, dia: a.dia, ini: Math.max(a.ini, b.ini), fin: Math.min(a.fin, b.fin) });
  return cruces;
}

function ubicarSesiones(azar, duraciones, ocupadas) {
  for (let intento = 0; intento < 2000; intento++) {
    const sesiones = [];
    for (const dur of duraciones) {
      const [desde, hasta] = azar.elegir(JORNADAS);
      const ini = azar.entero(desde, hasta - dur);
      const [bloque, prefijo] = azar.elegir(BLOQUES);
      sesiones.push({
        dia: azar.prob(0.08) ? 5 : azar.entero(0, 4),
        ini, fin: ini + dur, bloque, salon: `${prefijo}-${azar.entero(1, 4)}${azar.entero(10, 80)}`,
      });
    }
    const diasDistintos = new Set(sesiones.map((s) => s.dia)).size === sesiones.length;
    if (diasDistintos && !sesiones.some((s) => ocupadas.some((o) => seCruzan(s, o)))) return sesiones;
  }
  throw new Error('No se pudo ubicar un grupo sin cruces');
}

/**
 * Asigna grupos a las asignaturas por ver. Garantiza que las del semestre propio
 * tengan al menos una combinación con cupo y sin cruces.
 */
export function generarOferta(programa, semestre, inglesHomologado = false) {
  const { cursos } = asignaturasPorVer(programa, semestre, inglesHomologado);
  const azar = crearAzar(`${programa.id}:${semestre}`);

  const ocupadas = [];
  const bases = new Map();
  for (const c of cursos.filter((x) => x.semestre === semestre)) {
    const base = ubicarSesiones(azar, duracionesDe(c), ocupadas);
    bases.set(c, base);
    ocupadas.push(...base);
  }

  let codigo = 201400 + azar.entero(0, 300);
  return cursos.map((c) => {
    const propia = bases.has(c);
    // Como en Gaitana, algunas asignaturas adelantadas no tienen programación.
    if (!propia && !SIEMPRE_ABIERTAS.test(c.nombre) && azar.prob(0.25)) return { ...c, grupos: [] };

    const duraciones = duracionesDe(c);
    const cupoBase = azar.elegir([20, 30, 40]);
    const grupos = [{
      sesiones: bases.get(c) ?? ubicarSesiones(azar, duraciones, []),
      cupo: cupoBase,
      inscritos: azar.entero(0, cupoBase - 4),
    }];
    for (let extra = azar.entero(1, 3); extra > 0; extra--) {
      const sesiones = ubicarSesiones(azar, duraciones, []);
      const choque = azar.elegir(ocupadas);
      // Se provocan cruces a propósito para que haya que decidir.
      if (choque && !bases.get(c)?.includes(choque) && azar.prob(0.5)) {
        const [desde, hasta] = JORNADAS.find(([d, h]) => choque.ini >= d && choque.fin <= h);
        const ini = Math.max(desde, Math.min(choque.ini, hasta - duraciones[0]));
        if (!sesiones.slice(1).some((s) => s.dia === choque.dia))
          Object.assign(sesiones[0], { dia: choque.dia, ini, fin: ini + duraciones[0] });
      }
      const cupo = azar.prob(0.1) ? 0 : azar.elegir([20, 30, 40]);
      grupos.push({ sesiones, cupo, inscritos: azar.prob(0.25) ? cupo : azar.entero(0, cupo) });
    }
    grupos.splice(azar.entero(0, grupos.length - 1), 0, grupos.shift());
    return {
      ...c,
      grupos: grupos.map((g, i) => ({
        ...g,
        codigo: String(codigo++),
        grupo: `${String(i + 1).padStart(2, '0')}/00`,
        docente: azar.elegir(DOCENTES),
        sesiones: g.sesiones.sort((a, b) => a.dia - b.dia),
      })),
    };
  });
}
