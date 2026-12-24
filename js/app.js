import { DIAS, HORAS, MAX_CREDITOS, asignaturasPorVer, buscarCruces, generarOferta } from './horario.js';

const CLAVE = 'simulador-matricula-usco-v2';
const DURACION = 60 * 60 * 1000;

const app = document.getElementById('app');
const modal = document.getElementById('modal');
const toast = document.getElementById('toast');

let pensum = [];
let oferta = [];
let estado = leer() ?? {};
let vista = 'cursos';
let cursoActivo = null;
let grupoActivo = null;

// Prellenado opcional desde la URL (lo usa la página local tras iniciar sesión).
const PREFILL = Object.fromEntries(new URLSearchParams(location.search));
let misDatos = null; // lista completa de datos scrapeados, para el popup

/* ---------- Utilidades ---------- */

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hora = (h, min = '00') => `${h % 12 || 12}:${min}${h < 12 ? 'AM' : 'PM'}`;
// Cada bloque de clase dura 45 minutos: de 9:00 a 11:45 son tres bloques.
const rango = (s) => `${DIAS[s.dia]} ${hora(s.ini)} - ${hora(s.fin - 1, '45')}`;
const numCreditos = (n) => `${n} ${n === 1 ? 'crédito' : 'créditos'}`;

function leer() {
  try { return JSON.parse(localStorage.getItem(CLAVE)); } catch { return null; }
}
function guardarEstado() {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* modo privado: seguimos en memoria */ }
}

const programa = () => pensum.find((p) => p.id === estado.estudiante.programa);
const matriculados = () =>
  oferta.flatMap((curso) => {
    const grupo = curso.grupos.find((g) => g.codigo === estado.seleccion[curso.id]);
    return grupo ? [{ curso, grupo }] : [];
  });
const otrosMatriculados = (curso) => matriculados().filter((m) => m.curso !== curso);
const creditos = () => matriculados().reduce((s, m) => s + m.curso.creditos, 0);
const restante = () => (estado.inicio ? Math.max(0, estado.inicio + DURACION - Date.now()) : DURACION);
const agotado = () => restante() === 0;

function avisar(texto) {
  toast.textContent = texto;
  toast.classList.add('visible');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => toast.classList.remove('visible'), 3500);
}

/** Modal al estilo del original. Resuelve con el valor del botón pulsado. */
function preguntar({ icono = '!', titulo, cuerpo = '', botones }) {
  modal.innerHTML = `
    <form method="dialog">
      <div class="modal-icono ${{ '✓': 'ok', '✕': 'error' }[icono] ?? ''}" aria-hidden="true">${icono}</div>
      <h2 id="modal-titulo">${titulo}</h2>
      <div class="modal-cuerpo">${cuerpo}</div>
      <div class="modal-botones">${botones
        .map(([valor, texto], i) => `<button class="btn ${i ? 'btn-gris' : ''}" value="${valor}" ${i ? 'formnovalidate' : ''}>${texto}</button>`)
        .join('')}</div>
    </form>`;
  modal.returnValue = '';
  toast.classList.remove('visible');
  if (!modal.open) modal.showModal();
  return new Promise((r) => modal.addEventListener('close', () => r(modal.returnValue), { once: true }));
}

/* ---------- Ingreso ---------- */

const LOGO = '<img class="logo" src="img/logo-usco.png" width="235" height="60" alt="Universidad Surcolombiana">';

function marcoIngreso(contenido) {
  document.title = 'Simulador de matrícula USCO';
  app.innerHTML = `
    <div class="ingreso">
      <section class="ingreso-info">
        ${LOGO}
        <h1>Matrícula Estudiantes</h1>
        <h2>Esto es una práctica</h2>
        <p>Recorre el proceso completo sin afectar tu matrícula real, que se hace en Gaitana.</p>
        <h2>Asistencia académica</h2>
        <p>Si tienes dudas sobre cursos, cupos o asignaturas, contacta a la oficina de tu programa.</p>
        <h2>Revisa la información disponible</h2>
        <p>Las fechas y turnos de matrícula se publican en el portal de la Universidad.</p>
        <h2>Antes de matricular</h2>
        <p>Ten al día el pago, la encuesta SNIES, la evaluación docente y tu paz y salvo.</p>
      </section>
      <main>
        <div class="tarjeta panel">
          <header><h2>Iniciar Sesión</h2><p>Simulador, sin contraseña</p></header>
          ${contenido}
        </div>
      </main>
    </div>`;
}

function pintarIngreso() {
  marcoIngreso(`
    <form id="form-ingreso">
      <label>Código estudiantil
        <input name="codigo" autocomplete="off" required maxlength="12"
          pattern="[uU]?20[0-9]{9}" placeholder="20261000000" title="11 dígitos, por ejemplo 20261000000">
      </label>
      <label>Nombre
        <input name="nombre" autocomplete="name" required maxlength="60" placeholder="Como quieres verlo en el simulador">
      </label>
      <label>Programa
        <select name="programa">${pensum
          .map((p) => `<option value="${p.id}" ${p.id === 'ingenieria-de-software' ? 'selected' : ''}>${esc(p.nombre)}</option>`)
          .join('')}</select>
      </label>
      <label>Semestre a matricular <select name="semestre"></select></label>
      <label class="casilla"><input type="checkbox" name="ingles"> Ya homologué los cuatro niveles de inglés</label>
      <button class="btn">Ingresar</button>
      <small>Nunca escribas aquí la contraseña de tu cuenta institucional. Tus datos se quedan en este navegador.</small>
    </form>`);
  const form = document.getElementById('form-ingreso');
  const llenarSemestres = () => {
    const p = pensum.find((x) => x.id === form.programa.value);
    const previo = Number(form.semestre.value) || 2;
    form.semestre.innerHTML = p.semestres
      .map((_, i) => `<option value="${i + 1}" ${i + 1 === Math.min(previo, p.semestres.length) ? 'selected' : ''}>Semestre ${i + 1}</option>`)
      .join('');
  };
  llenarSemestres();
  form.programa.addEventListener('change', llenarSemestres);
  // Si la página local pasó datos reales, se prellenan (el usuario puede cambiarlos).
  if (PREFILL.nombre || PREFILL.programa) {
    if (PREFILL.codigo) form.codigo.value = PREFILL.codigo;
    if (PREFILL.nombre) form.nombre.value = PREFILL.nombre;
    if (PREFILL.programa && pensum.some((p) => p.id === PREFILL.programa)) {
      form.programa.value = PREFILL.programa;
      llenarSemestres();
    }
    if (PREFILL.semestre) form.semestre.value = PREFILL.semestre;
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    estado = {
      tema: estado.tema,
      paso: 'token',
      estudiante: {
        codigo: d.codigo.replace(/^u/i, ''),
        nombre: d.nombre.trim() || 'Estudiante de prueba',
        programa: d.programa,
        semestre: Number(d.semestre),
        ingles: Boolean(d.ingles),
      },
      requisitos: {},
      seleccion: {},
      inicio: null,
    };
    guardarEstado();
    abrirSesion();
  });
}

function pintarToken() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const token = Array.from({ length: 5 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
  marcoIngreso(`
    <form id="form-token" class="centrado">
      <h3>Verificación en dos pasos</h3>
      <p>En la matrícula real llega un código de 5 caracteres a tu correo institucional. Ten el correo abierto ese día.</p>
      <p class="token-demo">Tu código de práctica es <strong>${token}</strong></p>
      <label for="token">Código de verificación</label>
      <input id="token" name="token" class="token" maxlength="5" required autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="token-error">
      <p id="token-error" class="error" role="alert"></p>
      <button class="btn">Verificar y acceder</button>
      <button class="enlace" type="button" data-accion="salirDirecto">Salir e ingresar nuevamente</button>
    </form>`);
  const form = document.getElementById('form-token');
  form.token.focus();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.token.value.trim().toUpperCase() === token) return irAPaso('datos');
    document.getElementById('token-error').textContent = 'El código no coincide. Escríbelo como aparece arriba.';
    form.token.select();
  });
}

/* ---------- Pasos previos y cierre ---------- */

const AVATAR = '<svg viewBox="0 0 92 112" class="avatar" aria-hidden="true"><path d="M0 0h92v112H0z" fill="#cfd8dc"/><path d="M8 112c0-26 16-36 38-36s38 10 38 36z" fill="#4d626c"/><path d="M37 62h18v18q-9 9-18 0z" fill="#d9a987"/><ellipse cx="46" cy="46" rx="18" ry="22" fill="#e8bd9d"/><path d="M27 45c-3-24 8-30 20-30s22 7 18 30c-3-10-8-14-19-14s-16 4-19 14z" fill="#3a2f2b"/></svg>';
// Foto real cuando la pasa la página local; si no, el avatar genérico.
const FOTO_HTML = PREFILL.foto ? `<img class="avatar" src="${encodeURI(PREFILL.foto)}" alt="Foto del estudiante">` : AVATAR;

function marcoPaso(titulo, subtitulo, contenido) {
  document.title = `${titulo} · Simulador USCO`;
  app.innerHTML = `
    <div class="paso">
      <header class="paso-barra"><span class="foto-mini">${FOTO_HTML}</span>${esc(estado.estudiante.nombre)}</header>
      <main><section class="tarjeta panel">
        <header><h1>${titulo}</h1><p>${subtitulo}</p></header>
        <div class="paso-cuerpo">${contenido}</div>
      </section></main>
      <footer>Simulador educativo, no oficial</footer>
    </div>`;
}

const pintarDatos = () => marcoPaso('Tratamiento de datos personales', 'Lea atentamente la información', `
  <p>Señor(a) estudiante, para acceder al módulo de Matrícula, Adiciones y Cancelaciones debe aceptar el tratamiento de datos de la Universidad Surcolombiana.</p>
  <p class="nota">En este simulador no se envía ningún dato: todo se queda en tu navegador.</p>
  <div class="botones"><button class="btn" data-accion="aceptarDatos">Ir al módulo</button>
  <button class="btn" data-accion="salir">Cerrar Sesión</button></div>`);

const REQUISITOS = [
  { id: 'pago', nombre: 'Pago de la matrícula financiera', boton: 'Simular pago',
    texto: 'El pago puede tardar hasta 24 horas en validarse. No lo dejes para el mismo día.' },
  { id: 'snies', nombre: 'Encuesta SNIES', boton: 'Diligenciar encuesta',
    texto: 'Es obligatoria por exigencia del Ministerio de Educación.' },
  { id: 'evaluacion', nombre: 'Evaluación docente', boton: 'Diligenciar evaluación',
    texto: 'Calificas a los docentes del semestre que terminó.' },
  { id: 'pazysalvo', nombre: 'Paz y salvo', cumplido: true,
    texto: 'Sin deudas por préstamos de libros, materiales o laboratorio.' },
];
const cumple = (q) => q.cumplido || estado.requisitos[q.id];

function pintarRequisitos() {
  const faltan = REQUISITOS.filter((q) => !cumple(q)).length;
  marcoPaso('Requisitos para la matrícula', 'El sistema no permite matricular hasta cumplirlos todos', `
    <ul class="requisitos">${REQUISITOS.map((q) => `
      <li class="${cumple(q) ? 'cumplido' : ''}">
        <span class="marca-req" aria-hidden="true">${cumple(q) ? '✓' : '!'}</span>
        <div><strong>${q.nombre}</strong><p>${q.texto}</p></div>
        ${cumple(q) ? '<span class="estado-req">Cumplido</span>' : `<button class="btn btn-mini" data-requisito="${q.id}">${q.boton}</button>`}
      </li>`).join('')}</ul>
    <p role="status">${faltan ? `Te ${faltan === 1 ? 'falta 1 requisito' : `faltan ${faltan} requisitos`}.` : 'Ya cumples todos los requisitos.'}</p>
    <div class="botones"><button class="btn" data-accion="entrarMatricula" ${faltan ? 'disabled' : ''}>Continuar a la matrícula</button>
    <button class="btn btn-gris" data-accion="salir">Cerrar Sesión</button></div>`);
}

const selector = (etiqueta, opciones) => `
  <label>${etiqueta}<select required><option value="">Selecciona</option>${opciones.map((o) => `<option>${o}</option>`).join('')}</select></label>`;
const ESCALA = ['5 - Excelente', '4 - Bueno', '3 - Aceptable', '2 - Regular', '1 - Deficiente'];
const FORMULARIOS = {
  pago: { titulo: 'Simular el pago', enviar: 'Marcar como pagado',
    cuerpo: '<p>Aquí no se paga nada. En el proceso real descargas la liquidación y pagas dentro de las fechas de la circular.</p>' },
  snies: { titulo: 'Encuesta SNIES de práctica', enviar: 'Enviar encuesta',
    cuerpo: `<p>Preguntas de ejemplo; las reales son otras. No se guardan tus respuestas.</p>
      ${selector('¿Cómo llegas a la Universidad?', ['A pie', 'Bicicleta', 'Transporte público', 'Vehículo propio'])}
      ${selector('¿Tienes internet donde estudias?', ['Sí', 'No'])}` },
  evaluacion: { titulo: 'Evaluación docente de práctica', enviar: 'Enviar evaluación',
    cuerpo: `<p>Docentes ficticios. No se guardan tus respuestas.</p>
      ${['Docente Prueba Uno', 'Docente Prueba Dos', 'Docente Prueba Tres'].map((d) => selector(d, ESCALA)).join('')}` },
};

async function diligenciar(id) {
  const f = FORMULARIOS[id];
  const r = await preguntar({ icono: '?', titulo: f.titulo, cuerpo: f.cuerpo, botones: [['si', f.enviar], ['no', 'Cancelar']] });
  if (r === 'si') {
    estado.requisitos[id] = true;
    guardarEstado();
    avisar('Requisito cumplido');
  }
  pintarRequisitos();
  (document.querySelector(`[data-requisito="${id}"]`) ?? document.querySelector('.requisitos button, .botones button')).focus();
}

const pintarGuardada = () => marcoPaso('Matrícula guardada', 'Ha terminado exitosamente su proceso de matrícula', `
  <p>En la matrícula real recibirías un correo de confirmación con tu horario. Aquí puedes ver un certificado de ejemplo.</p>
  <div class="botones"><button class="btn" data-accion="verCertificado">Ver certificado</button>
  <button class="btn btn-gris" data-accion="reiniciar">Practicar otra vez</button>
  <button class="btn" data-accion="salir">Cerrar Sesión</button></div>`);

function pintarCertificado() {
  const e = estado.estudiante;
  document.title = 'Certificado de práctica · Simulador USCO';
  app.innerHTML = `
    <main class="certificado-marco">
      <div class="botones no-imprimir"><button class="btn" data-accion="imprimir">Imprimir</button>
        <button class="btn btn-gris" data-accion="volverGuardada">Volver</button></div>
      <article class="certificado">
        <header>${LOGO}<div><h1>Certificado de matrícula</h1><p>SIMULACIÓN, SIN VALIDEZ</p></div></header>
        <h2>Información del estudiante</h2>
        <dl><div><dt>Nombre:</dt> <dd>${esc(e.nombre)}</dd></div><div><dt>Código:</dt> <dd>${esc(e.codigo)}</dd></div>
          <div><dt>Programa:</dt> <dd>${esc(programa().nombre)}</dd></div><div><dt>Créditos Matriculados:</dt> <dd>${creditos()}</dd></div></dl>
        <h2>Cursos matriculados</h2>
        <table><thead><tr><th>Código</th><th>Curso</th><th>Grupo</th><th>Créditos</th><th>Horario</th></tr></thead>
          <tbody>${matriculados().map(({ curso, grupo }) => `<tr><td>${grupo.codigo}</td><td>${esc(curso.nombre)}</td><td>${grupo.grupo.slice(0, 2)}</td>
            <td>${curso.creditos}</td><td>${grupo.sesiones.map(rango).join('<br>')}</td></tr>`).join('')}</tbody></table>
        <footer>Documento de práctica generado por un simulador educativo. No es un documento de la Universidad Surcolombiana.</footer>
      </article>
    </main>`;
}

/* ---------- Navegación entre pasos ---------- */

function irAPaso(paso) {
  estado.paso = paso;
  guardarEstado();
  abrirSesion();
  scrollTo(0, 0);
}

function abrirSesion() {
  const e = estado.estudiante;
  oferta = generarOferta(programa(), e.semestre, e.ingles);
  cursoActivo = null;
  grupoActivo = null;
  vista = 'cursos';
  ({ token: pintarToken, datos: pintarDatos, requisitos: pintarRequisitos, guardada: pintarGuardada,
    certificado: pintarCertificado, matricula: abrirMatricula })[estado.paso]();
}

async function abrirMatricula() {
  pintar();
  if (estado.aceptado) return;
  const r = await preguntar({
    titulo: '¿Acepta la realización de su matrícula académica para el calendario actual?',
    botones: [['si', 'Sí'], ['no', 'No']],
  });
  if (r !== 'si') return irAPaso('requisitos');
  estado.aceptado = true;
  guardarEstado();
}

function salir() {
  estado = { tema: estado.tema };
  guardarEstado();
  pintarIngreso();
}

/* ---------- Pantalla de matrícula ---------- */

const ICONOS = {
  cursos: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>',
  horario: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  tema: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>',
  tutorial: '<path d="M12 7v13M12 7C10 5 7 5 3 5v13c4 0 7 0 9 2 2-2 5-2 9-2V5c-4 0-7 0-9 2z"/>',
};
const nav = (accion, texto) => `
  <button data-accion="${accion}" ${vista === accion ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[accion]}</svg>${texto}
  </button>`;

function pintar() {
  const e = estado.estudiante;
  const { creditosAprobados, creditosPrograma } = asignaturasPorVer(programa(), e.semestre, e.ingles);
  const dato = (k, v) => `<div><dt>${k}:</dt> <dd>${v}</dd></div>`;
  document.title = `${vista === 'horario' ? 'Mi horario' : 'Matrícula'} · Simulador USCO`;

  app.innerHTML = `
    <div class="marco ${vista === 'cursos' && cursoActivo ? 'con-curso' : ''} vista-${vista}">
      <nav class="lateral" aria-label="Principal">
        ${nav('cursos', 'Cursos')}${nav('horario', 'Horario')}${nav('tema', 'Tema')}${nav('tutorial', 'Tutorial')}
      </nav>
      <aside class="asignaturas">
        <h2>Asignaturas por ver</h2>
        ${oferta.map(tarjetaCurso).join('')}
      </aside>
      <main>
        <header class="encabezado">
          ${LOGO}
          <div>
            <button class="btn solo-movil" data-accion="asignaturas">Asignaturas</button>
            <button class="btn" data-accion="guardar">Guardar</button>
            <button class="btn" data-accion="salir">Cerrar Sesión</button>
          </div>
        </header>
        <section class="tarjeta ficha">
          <div class="foto">${FOTO_HTML}</div>
          <div>
            <h1>${esc(e.nombre)}</h1>
            <dl>
              ${dato('Código', esc(e.codigo))}${dato('Programa', esc(programa().nombre))}${dato('Sede', esc(PREFILL.sede || 'Neiva'))}
              ${dato('Periodo', esc(PREFILL.periodo || 'Simulación'))}${dato('Créditos Aprobados', PREFILL.aprob ? esc(PREFILL.aprob) : `${creditosAprobados} de ${creditosPrograma}`)}
              ${PREFILL.puntaje ? dato('Puntaje', esc(PREFILL.puntaje)) : ''}${dato('Créditos Matriculados', `<strong>${creditos()} de ${MAX_CREDITOS}</strong>`)}
            </dl>
            ${misDatos && misDatos.length ? '<button class="btn btn-datos" data-accion="verDatos">Ver todos mis datos</button>' : ''}
          </div>
        </section>
        <div class="barra">
          <p class="reloj"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS.horario}</svg>Tiempo restante: <strong id="reloj"></strong></p>
          <button class="btn" data-accion="${vista === 'horario' ? 'cursos' : 'horario'}">${vista === 'horario' ? 'Volver a Cursos' : 'Ver Mi Horario'}</button>
        </div>
        ${vista === 'cursos' ? seccionGrupos() : seccionHorario()}
      </main>
    </div>`;
  pintarReloj();
}

function tarjetaCurso(c) {
  const grupo = c.grupos.find((g) => g.codigo === estado.seleccion[c.id]);
  return `
    <button class="curso" data-curso="${c.id}" aria-pressed="${vista === 'cursos' && c.id === cursoActivo}">
      <strong>${esc(c.nombre)}</strong>
      <span>${numCreditos(c.creditos)} • Semestre ${c.semestre}</span>
      ${grupo ? `<span class="marca">✓ Matriculada, grupo ${grupo.grupo}</span>` : ''}
    </button>`;
}

function seccionGrupos() {
  const c = oferta.find((x) => x.id === cursoActivo);
  if (!c) return `
    <section class="grupos" id="grupos"><h2>Cursos disponibles</h2>
      <p class="vacio">Elige una asignatura de la lista para ver sus cursos.</p></section>`;
  const g = c.grupos.find((x) => x.codigo === grupoActivo);
  return `
    <section class="grupos" id="grupos" tabindex="-1">
      <h2>Cursos disponibles</h2>
      <p>${esc(c.nombre)} (${c.id}) · <strong>${numCreditos(c.creditos)}</strong> · Semestre ${c.semestre}</p>
      <div class="grupos-cuerpo ${g ? 'con-detalle' : ''}">
        ${g ? detalleGrupo(c, g) : ''}
        <div>
          <table class="tabla-grupos">
            <thead><tr><th>Código</th><th>Docente</th><th>Asignatura</th><th>Grupo</th><th>Cupos</th></tr></thead>
            <tbody>${c.grupos.map((x) => filaGrupo(c, x)).join('')}</tbody>
          </table>
          <p class="nota">${g ? '' : 'Selecciona un curso para ver su horario. '}Cupos: inscritos / total. En gris, sin cupo.</p>
        </div>
      </div>
    </section>`;
}

const esMio = (c, g) => estado.seleccion[c.id] === g.codigo;
const cupos = (c, g) => `${g.inscritos + (esMio(c, g) ? 1 : 0)}/${g.cupo}`;

function filaGrupo(c, g) {
  const lleno = g.inscritos >= g.cupo && !esMio(c, g);
  return `
    <tr class="${lleno ? 'lleno' : 'elegible'} ${g.codigo === grupoActivo ? 'activo' : ''}" ${lleno ? '' : `data-fila="${g.codigo}"`}>
      <td>${lleno ? g.codigo : `<button class="codigo" data-ver="${g.codigo}" aria-pressed="${g.codigo === grupoActivo}" aria-label="Ver horario del curso ${g.codigo}, grupo ${g.grupo}">${g.codigo}</button>`}</td>
      <td>${g.docente}</td>
      <td class="col-asignatura">${esc(c.nombre)}</td>
      <td>${g.grupo}${lleno ? ' <span title="Sin cupo">🚫</span>' : ''}${esMio(c, g) ? ' ✓' : ''}</td>
      <td>${cupos(c, g)}</td>
    </tr>`;
}

function detalleGrupo(c, g) {
  const mio = esMio(c, g);
  const texto = mio ? 'Retirar' : estado.seleccion[c.id] ? 'Cambiar a este grupo' : 'Matricular';
  return `
    <article class="tarjeta detalle" id="detalle" tabindex="-1" aria-label="Horario del curso ${g.codigo}">
      <header><strong>${esc(c.nombre)}</strong><span>Curso ${g.codigo} · Grupo ${g.grupo}</span></header>
      <div class="detalle-cuerpo">
        <p><b>Docente:</b> ${g.docente}<br><b>Cupos:</b> ${cupos(c, g)}<br><b>Créditos:</b> ${c.creditos}</p>
        <h3>Horario</h3>
        ${g.sesiones.map((s) => `<div class="sesion"><strong>${rango(s)}</strong>
          <p class="chips"><span><b>Bloque:</b> ${s.bloque}</span><span><b>Salón:</b> ${s.salon}</span></p></div>`).join('')}
        <button class="btn ${mio ? 'btn-gris' : ''}" data-grupo="${g.codigo}" ${agotado() ? 'disabled' : ''}>${texto}</button>
        <button class="btn btn-gris" data-accion="cerrarDetalle">Cerrar</button>
      </div>
    </article>`;
}

/* ---------- Horario ---------- */

function seccionHorario() {
  const ses = matriculados()
    .flatMap(({ curso, grupo }) =>
      grupo.sesiones.map((s) => ({ ...s, curso, docente: grupo.docente, color: `color-${oferta.indexOf(curso) % 10}` })))
    .sort((a, b) => a.dia - b.dia || a.ini - b.ini);
  if (!ses.length) return `
    <section class="horario" id="horario"><h2>Mi horario</h2>
      <p class="vacio">Aún no has matriculado asignaturas.</p></section>`;

  const filas = HORAS.map((h) => `
    <tr><th scope="row">${hora(h)}</th>${DIAS.map((_, d) => {
      const s = ses.find((x) => x.dia === d && h >= x.ini && h < x.fin);
      return `<td>${s ? `<div class="bloque ${s.color}">${esc(s.curso.nombre)}<small>${s.salon}</small></div>` : ''}</td>`;
    }).join('')}</tr>`).join('');

  const lista = DIAS.map((dia, d) => {
    const bloques = ses.filter((s) => s.dia === d)
      .flatMap((s) => HORAS.filter((h) => h >= s.ini && h < s.fin).map((h) => ({ ...s, h })));
    return bloques.length ? `<section><h3>${dia}</h3>${bloques.map((s) => `
      <article class="clase">
        <div class="clase-hora"><b>${hora(s.h)}</b><small>Inicio</small><b>${hora(s.h, '45')}</b><small>Fin</small></div>
        <div><strong>${esc(s.curso.nombre)}</strong><small>${s.curso.id}</small>
          <p class="chips"><span><b>Bloque:</b> ${s.bloque}</span><span><b>Salón:</b> ${s.salon}</span></p>
          <small>${s.docente}</small></div>
      </article>`).join('')}</section>` : '';
  }).join('');

  return `
    <section class="horario" id="horario">
      <div class="horario-titulo"><h2>Mi horario</h2>
        <button class="btn btn-gris btn-mini" data-accion="imprimir">Imprimir</button></div>
      <div class="lista-clases">${lista}</div>
      <h2>Vista semanal</h2>
      <div class="rejilla-marco" tabindex="0" role="region" aria-label="Vista semanal">
        <table class="rejilla"><thead><tr><th>Hora</th>${DIAS.map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table>
      </div>
    </section>`;
}

/* ---------- Acciones ---------- */

const irA = (id) => {
  const el = document.getElementById(id);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};

function repintarConFoco(selector) {
  const desplazamiento = document.querySelector('.asignaturas').scrollTop;
  pintar();
  document.querySelector('.asignaturas').scrollTop = desplazamiento;
  document.querySelector(selector)?.focus({ preventScroll: true });
}

async function alternarGrupo(codigo) {
  const curso = oferta.find((c) => c.id === cursoActivo);
  const grupo = curso.grupos.find((g) => g.codigo === codigo);
  const foco = `[data-grupo="${codigo}"]`;
  if (agotado()) return avisarAgotado();

  if (estado.seleccion[curso.id] === codigo) {
    const r = await preguntar({
      titulo: '¿Retirar esta asignatura?',
      cuerpo: `<p>Liberas tu cupo en ${esc(curso.nombre)}. En la matrícula real otra persona podría tomarlo.</p>`,
      botones: [['si', 'Retirar'], ['no', 'Cancelar']],
    });
    if (r !== 'si') return repintarConFoco(foco);
    delete estado.seleccion[curso.id];
    avisar('Asignatura retirada');
  } else {
    const cruces = buscarCruces(grupo, otrosMatriculados(curso));
    if (cruces.length) {
      await preguntar({
        titulo: 'Cruce de horario',
        cuerpo: `<p>No puedes matricular el grupo ${grupo.grupo} de ${esc(curso.nombre)} porque se cruza con:</p>
          <ul>${cruces.map((x) => `<li><strong>${esc(x.curso.nombre)}</strong><br>${rango(x)}</li>`).join('')}</ul>
          <p>Prueba otro grupo, o cambia el grupo de la otra asignatura.</p>`,
        botones: [['ok', 'Entendido']],
      });
      return repintarConFoco(foco);
    }
    const actuales = otrosMatriculados(curso).reduce((s, m) => s + m.curso.creditos, 0);
    if (actuales + curso.creditos > MAX_CREDITOS) {
      await preguntar({
        titulo: 'Superas el límite de créditos',
        cuerpo: `<p>Llevas ${actuales} créditos y ${esc(curso.nombre)} suma ${curso.creditos}. El máximo es ${MAX_CREDITOS}.</p>`,
        botones: [['ok', 'Entendido']],
      });
      return repintarConFoco(foco);
    }
    const cambio = Boolean(estado.seleccion[curso.id]);
    estado.seleccion[curso.id] = codigo;
    // En el proceso real el reloj arranca al registrar el primer curso.
    estado.inicio ??= Date.now();
    avisar(cambio ? `Cambiaste al grupo ${grupo.grupo}` : 'Asignatura matriculada. Recuerda guardar al final.');
  }
  guardarEstado();
  repintarConFoco(foco);
}

async function guardar() {
  const lista = matriculados();
  if (agotado()) return avisarAgotado();
  if (!lista.length)
    return preguntar({ titulo: 'Todavía no has matriculado nada', cuerpo: '<p>Matricula al menos un curso antes de guardar.</p>', botones: [['ok', 'OK']] });
  const faltan = oferta.filter((c) => c.semestre === estado.estudiante.semestre && !estado.seleccion[c.id]);
  const r = await preguntar({
    titulo: '¿Guardar la matrícula?',
    cuerpo: `<p>${lista.length === 1 ? '1 asignatura' : `${lista.length} asignaturas`}, ${numCreditos(creditos())}. Al guardar termina el proceso.</p>
      ${faltan.length ? `<p>No has matriculado de tu semestre:</p><ul>${faltan.map((c) => `<li>${esc(c.nombre)}</li>`).join('')}</ul>` : ''}`,
    botones: [['si', 'Guardar'], ['no', 'Seguir editando']],
  });
  if (r !== 'si') return;
  if (agotado()) return avisarAgotado();
  irAPaso('guardada');
}

function reiniciar() {
  Object.assign(estado, { seleccion: {}, requisitos: {}, inicio: null, aceptado: false });
  irAPaso('datos');
}

async function elegirCurso(id) {
  const c = oferta.find((x) => x.id === id);
  vista = 'cursos';
  grupoActivo = null;
  const desplazamiento = document.querySelector('.asignaturas').scrollTop;
  cursoActivo = c.grupos.length ? id : null;
  pintar();
  document.querySelector('.asignaturas').scrollTop = desplazamiento;
  if (c.grupos.length) return irA('grupos');
  await preguntar({
    icono: '✕',
    titulo: `No se encontraron cursos para ${esc(c.nombre)} en el calendario actual`,
    cuerpo: `<p>Esto podría ser por:</p><ul>
      <li>No existe programación para la asignatura en el calendario actual.</li>
      <li>Los cursos son exclusivos para un plan diferente al suyo.</li>
      <li>Los cursos son sólo para estudiantes del primer semestre.</li></ul>
      <p>Por favor, contáctese con su programa.</p>`,
    botones: [['ok', 'OK']],
  });
  document.querySelector(`[data-curso="${id}"]`)?.focus({ preventScroll: true });
}

function verGrupo(codigo) {
  grupoActivo = codigo;
  const desplazamiento = document.querySelector('.asignaturas').scrollTop;
  pintar();
  document.querySelector('.asignaturas').scrollTop = desplazamiento;
  irA('detalle');
}

async function avisarAgotado() {
  const r = await preguntar({
    titulo: 'Se acabó el tiempo',
    cuerpo: '<p>Pasaron los 60 minutos y no guardaste. Practica otra vez para hacerlo con más calma.</p>',
    botones: [['nuevo', 'Practicar otra vez'], ['ok', 'Cerrar']],
  });
  if (r === 'nuevo') reiniciar();
}

const tutorial = () => preguntar({
  icono: '?',
  titulo: 'Cómo matricular',
  cuerpo: `<ol>
    <li>Elige una asignatura en <strong>Asignaturas por ver</strong>. Salen las que ya puedes ver, incluso de semestres más adelante si no tienen prerrequisito.</li>
    <li>Selecciona un curso de la tabla para ver su horario.</li>
    <li>Pulsa <strong>Matricular</strong>. Desde la primera tienes <strong>60 minutos</strong>.</li>
    <li>Si se cruza con otra, tendrás que elegir otro grupo.</li>
    <li>Puedes llegar hasta <strong>${MAX_CREDITOS} créditos</strong>.</li>
    <li>Revisa tu horario y pulsa <strong>Guardar</strong>.</li></ol>
    <p>${programa().oficial
      ? 'Asignaturas, créditos y prerrequisitos salen del plan de estudios de tu programa.'
      : 'Las asignaturas salen del pensum publicado; los créditos y prerrequisitos de tu programa son aproximados.'}
      Los grupos, docentes, salones y cupos son inventados.</p>`,
  botones: [['ok', 'Entendido']],
});

function aplicarTema() {
  document.documentElement.dataset.tema = estado.tema ?? 'claro';
}

const acciones = {
  cursos() { vista = 'cursos'; pintar(); scrollTo(0, 0); },
  horario() { vista = 'horario'; pintar(); scrollTo(0, 0); },
  asignaturas() { vista = 'cursos'; cursoActivo = grupoActivo = null; pintar(); scrollTo(0, 0); },
  cerrarDetalle() {
    const foco = `[data-ver="${grupoActivo}"]`;
    grupoActivo = null;
    repintarConFoco(foco);
  },
  tema() { estado.tema = estado.tema === 'oscuro' ? 'claro' : 'oscuro'; guardarEstado(); aplicarTema(); },
  tutorial,
  guardar,
  reiniciar,
  imprimir: () => print(),
  aceptarDatos: () => irAPaso('requisitos'),
  entrarMatricula: () => irAPaso('matricula'),
  verDatos() {
    if (!misDatos || !misDatos.length) return;
    const filas = misDatos.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('');
    preguntar({
      icono: '✓',
      titulo: 'Mis datos (USCO a la mano)',
      cuerpo: `<ul class="datos-scrape">${filas}</ul>
        <p class="nota-datos">Traídos con tu sesión desde la API oficial. Scraping autenticado.</p>`,
      botones: [['ok', 'Cerrar']],
    });
  },
  verCertificado: () => irAPaso('certificado'),
  volverGuardada: () => irAPaso('guardada'),
  salirDirecto: salir,
  async salir() {
    const r = await preguntar({
      titulo: '¿Cerrar sesión?',
      cuerpo: '<p>Se borrará esta práctica de tu navegador.</p>',
      botones: [['si', 'Cerrar sesión'], ['no', 'Cancelar']],
    });
    if (r === 'si') salir();
  },
};

app.addEventListener('click', (e) => {
  const fila = e.target.closest('[data-fila]');
  if (fila) return verGrupo(fila.dataset.fila);
  const b = e.target.closest('button');
  if (!b) return;
  const { accion, grupo, curso, requisito } = b.dataset;
  if (accion) acciones[accion]();
  else if (grupo) alternarGrupo(grupo);
  else if (curso) elegirCurso(curso);
  else if (requisito) diligenciar(requisito);
});

/* ---------- Reloj ---------- */

function pintarReloj() {
  const el = document.getElementById('reloj');
  if (!el) return;
  const seg = Math.ceil(restante() / 1000);
  el.textContent = seg > 300 ? `${Math.ceil(seg / 60)} min` : `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;
  el.parentElement.classList.toggle('urgente', seg <= 300);
}

let estabaAgotado = false;
setInterval(() => {
  if (estado.paso !== 'matricula') return;
  pintarReloj();
  const ahora = agotado();
  if (ahora && !estabaAgotado && !modal.open) {
    estabaAgotado = true;
    pintar();
    avisarAgotado();
  } else if (!ahora) estabaAgotado = false;
}, 1000);

/* ---------- Arranque ---------- */

aplicarTema();
try {
  const r = await fetch('data/pensum.json');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  pensum = await r.json();
  // La página local pasó un login autenticado: se entra al simulador identificado.
  const progAuth = pensum.find((p) => p.id === PREFILL.programa);
  if (PREFILL.auth && progAuth) {
    misDatos = await fetch('mis-datos.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    estado = {
      tema: estado.tema,
      // Tras el login real se pasa por la verificación estilizada, datos y requisitos.
      paso: 'token',
      estudiante: {
        codigo: (PREFILL.codigo || '').replace(/^u/i, ''),
        nombre: PREFILL.nombre || 'Estudiante',
        programa: PREFILL.programa,
        semestre: Math.min(Math.max(Number(PREFILL.semestre) || 2, 1), progAuth.semestres.length),
        ingles: false,
      },
      requisitos: {}, seleccion: {}, inicio: null,
    };
    guardarEstado();
    history.replaceState(null, '', location.pathname); // quita los datos de la URL
    abrirSesion();
  } else if (estado.estudiante && programa()) abrirSesion();
  else pintarIngreso();
} catch (error) {
  console.error(error);
  app.innerHTML = '<p class="cargando">No se pudieron cargar las asignaturas. Recarga la página.</p>';
}
