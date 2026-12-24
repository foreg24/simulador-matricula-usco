# Simulador de matrícula USCO

Proyecto social para que estudiantes de primeros semestres de la Universidad Surcolombiana practiquen su matrícula académica antes del día real.

No es la plataforma oficial y no se conecta con ella. No pide contraseñas y los datos que escribes se quedan en tu navegador.

## Qué se puede practicar

1. Ingreso con verificación en dos pasos y tratamiento de datos.
2. Requisitos previos: pago, encuesta SNIES, evaluación docente y paz y salvo.
3. Matrícula: asignaturas por ver, cursos, cupos, cruces, límite de 20 créditos y reloj de 60 minutos.
4. Horario en lista y en vista semanal.
5. Guardado y certificado de ejemplo, marcado como simulación.

Se puede matricular cualquier asignatura pendiente, de cualquier semestre, si ya se aprobaron sus prerrequisitos. El simulador supone que aprobaste todos los semestres anteriores.

## Qué es real y qué es de prueba

| Dato | Origen |
| --- | --- |
| Ingeniería de Software: asignaturas, créditos y prerrequisitos | Acuerdo CA 036 de 2019 (165 créditos) |
| Ingeniería Electrónica: asignaturas, créditos y prerrequisitos | Malla del plan 145202 y microdiseños (169 créditos) |
| Demás programas (33 en total): asignaturas por semestre | Scraping de las páginas de pregrado de usco.edu.co |
| Demás programas: créditos y prerrequisitos | Aproximados |
| Grupos, docentes, salones, cupos y códigos | Inventados |

En Software, exigir Inglés IV para el inglés especializado viene de la experiencia de estudiantes, no del acuerdo. La ubicación de los niveles de inglés y de Deporte formativo por semestre también es aproximada.

## Scraping del pensum

Las asignaturas por semestre de cada programa se obtienen de las páginas públicas de pregrado de `usco.edu.co` con un scraper propio, en vez de copiarlas a mano:

```
npm run pensum
```

Eso hace dos pasos:

1. `tools/scrape-pensum.mjs` descarga cada página `…/programas-pregrado/<programa>/`, lee la sección «Plan de Estudios» y guarda `data/pensum.scraped.json`.
2. `tools/build-pensum.mjs` arma `data/pensum.json`: para Software y Electrónica usa los planes oficiales con créditos y prerrequisitos; para el resto, los semestres recién scrapeados.

El scraper solo toma **información pública y no personal** (nombres de asignaturas). El parser y la fusión tienen pruebas en `test/scraper.test.js`.

### Scraper autenticado de tus propios datos

`tools/mis-datos.mjs` es una demostración de **scraping autenticado**: inicia sesión con *tu* usuario y contraseña de la USCO (el login OAuth real de USCO a la mano), maneja el token Bearer y consulta la API del estudiante para mostrar **tu** nombre, identificación y programa.

```
npm run mis-datos
```

Reglas de privacidad, por diseño:

- Corre **solo en tu computador**; no es una página web.
- La contraseña se pide al momento y **no se guarda, no se imprime ni se sube** a ningún lado: viaja únicamente al `/oauth/token` de la USCO, igual que la app oficial.
- Consulta **solo tu propio código** (el que viene dentro de tu token), nunca el de otra persona.

Deliberadamente **no** se expone esto en el simulador público ni se consulta el dato de terceros por código: eso revelaría nombre e identificación de personas que no lo autorizaron, protegidos por la Ley 1581 de 2012 (habeas data).

### Por qué no se consulta el nombre del estudiante por código

Se evaluó resolver el nombre a partir del código estudiantil. **No se incluyó a propósito.** Sería una página pública donde cualquiera, con un código ajeno, obtendría el nombre de esa persona —y los códigos circulan en listas, carnés y correos—, así que expondría datos personales de terceros que no consintieron publicarlos. El simulador usa datos de prueba y solo raspa información pública institucional.

## Usarlo en tu computador

Necesitas Node.js 20 o superior.

```
npm run dev
```

Levanta el servidor local (http://localhost:4610): inicias sesión con tu
cuenta de la USCO y entras al simulador con tus datos reales. Corre solo en tu
computador; la contraseña no se guarda. Ver [Scraper autenticado](#scraper-autenticado-de-tus-propios-datos).

Para la versión de solo datos de prueba (sin iniciar sesión), usa
`npm run preview` y abre http://localhost:3000. Las pruebas: `npm test`.

## Estructura

- `js/horario.js`: genera los grupos y detecta cruces.
- `js/app.js`: pantallas e interacción.
- `data/pensum.json`: asignaturas por programa y semestre (generado con `npm run pensum`).
- `tools/scrape-pensum.mjs`, `tools/build-pensum.mjs`: scraper y ensamblado del pensum.
- `tools/usco-datos.mjs`, `tools/servidor-local.mjs`, `tools/mis-datos.mjs`: scraper autenticado y servidor local.
- `test/`: pruebas de la lógica de horarios y del scraper.

## Publicar en Vercel

Importa el repositorio en Vercel y deja el preset en **Other**. El build (`npm run build`) prepara en `dist/` solo los archivos estáticos del simulador; Vercel publica esa carpeta. El servidor local de inicio de sesión no se despliega: la versión pública usa datos de prueba y no debe pedir credenciales.
