<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/17df0b3a-76d2-449b-b2ca-ce2b637397d3

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Compilación reproducible y Docker

La etapa de compilación instala exactamente el lockfile con
`npm ci --include=dev --legacy-peer-deps` y ejecuta `npm run build:client`.
Los tipos `@types/react` y `@types/react-dom` son dependencias de desarrollo
explícitas: se necesitan para compilar JSX con React 19 incluso cuando se
ignoran las dependencias peer. No omitir las devDependencies en esta etapa.

Para reconstruir la imagen desde este directorio:
`docker build --progress=plain -t timia-hub .`
El control TypeScript permanece activo; no es necesario ampliar su presupuesto
de errores heredados para compilar los cambios T&M.

## Detalle de proyectos abiertos (T&M)

Desde Dashboard, al entrar a un proyecto abierto se muestran entregables,
actividades y etapas en tres pestañas:

- **Tareas Activas** (inicial): paneles desplegables para crear y editar la estructura.
  Conserva todas las actividades, incluidas las finalizadas.
- **Reporte Histórico**: estructura actual filtrada por persona y fecha fin,
  desplegada y solo lectura. En Panorama General se separa por developer con
  registros elegibles. No reconstruye versiones históricas almacenadas.
- **Kanban T&M**: tablero propio del proyecto, con sus cuatro estados y el mismo
  filtro de persona. Solo muestra etapas, con su Entregable y Actividad.

Al alternar pestañas se conservan la estructura y la expansión de Tareas Activas.
No se muestran las tarjetas globales de avance real ni tareas cerradas.
Las tres pestañas comparten un **Seguimiento operativo** con cuatro indicadores:
**Entregables activos** (no Finalizados), **Etapas bloqueadas**, **Alertas** y
**Etapas sin cambio >N días** (7 por defecto). Las incidencias cuentan etapas en Revisión con
tipo y justificación completos. Los cálculos respetan el filtro de persona,
incluidos sus contenedores de contexto, sin sumar etapas ocultas de terceros.

Debajo, **Foco de seguimiento** presenta bloqueantes, alertas y etapas estancadas,
en ese orden, con responsable, estado, justificación y ruta Entregable / Actividad.
Una etapa puede aparecer en incidencia y estancamiento; las cifras no se suman
como etapas únicas. Las revisiones incompletas se indican aparte. El panel es
de consulta, también en Reporte Histórico.

El campo opcional `estadoDesde` registra el instante ISO del estado inicial de
las etapas nuevas y de cada transición real posterior, desde cualquier vía.
Editar nombre, responsable, peso, fechas, justificación, comentarios o enlaces
no reinicia el reloj, tampoco recargar, sincronizar o reintentar un guardado ya
persistido. Las etapas antiguas conservan **Sin historial de estado** hasta su
próxima transición: no se deduce el dato de la fecha de creación ni del avance.
Solo las etapas no Finalizadas con más de **N × 24 horas** transcurridas entran
en el aviso de seguimiento; exactamente N días no cuenta. Los tiempos se
actualizan mientras la vista permanece abierta y al recuperar foco.
Este aviso no cambia el estado ni crea una incidencia de Revisión, y no envía
notificaciones externas. Tiempo sin cambio de estado no equivale a falta de avance.

Al crear un proyecto T&M se configura **Días sin cambio de estado**, un entero
positivo inicialmente en **7**. Los proyectos anteriores sin el campo
`diasSinCambioTym` usan 7; el umbral se aplica tanto a indicadores como al Kanban.
No se incorpora edición de este parámetro para proyectos existentes. Si una
configuración guardada es inválida, se avisa y se utiliza 7. El aviso siempre
requiere superar N días completos, no solo alcanzarlos. En **Foco de seguimiento**
se ocultan los grupos vacíos; si los tres lo están, aparece **Sin alertamientos**.
Los avisos de revisiones incompletas o falta de historial se conservan aparte.

### Reporte editable para correo T&M

**📋 VER REPORTE PARA CORREO** abre un modal editable usando el proyecto actual,
el colaborador seleccionado y el rango inclusivo **Fecha inicio / Fecha fin**,
inicialmente desde el primer día del mes hasta hoy. En Vista global solo se
incluyen etapas asignadas a developers activos con asignación vigente al proyecto.
No depende de la pestaña, columnas, búsquedas o filtros visuales de estado.

El rango se comparte con **Reporte Histórico** y se aplica a `fin`: incluye
etapas sin fecha fin y etapas cuya fecha fin esté dentro del rango, incluidos
ambos extremos. `estadoDesde`, `creada` e `inicio` no afectan este filtro. Cambiar
fechas actualiza el Histórico y la próxima generación del correo, sin alterar
Tareas Activas ni Kanban. El reporte muestra **estados actuales**, no reconstruye
estados históricos. Panorama General separa avances y consolidados por developer
activo asignado con coincidencias, utilizando el responsable de cada etapa,
no el de su actividad o entregable.
Backlog no se incluye; los elementos eliminados y sus ramas se excluyen por
visibilidad, aunque se conserven en la estructura.
La jerarquía se conserva como Entregable → Actividad → Etapa: Revisión se presenta
como **[Detenido]**, Finalizado como **[Completado]**, En Progreso sin etiqueta.
El estado manual del padre no excluye etapas elegibles.

Solo el **líder técnico efectivo del proyecto** obtiene contexto adicional en
Reporte Histórico: si una etapa bloqueante activa cumple los filtros de persona
y fecha, puede consultar todas las etapas de esa actividad, incluidas las de otro
responsable o fuera de fechas. Se identifican como **Contexto completo de actividad
bloqueada**, sin sumarlas a indicadores o coincidencias del rango ni crear grupos
de developers sin registros elegibles. Esta excepción nunca se aplica al correo:
cada etapa debe cumplir por sí misma sus filtros y exclusiones.

El HTML utiliza Inter/sans-serif, 0.82rem, interlineado 1.5 y texto negro sin
colores de estado ni fondos. Incluye **Avances Ejecutivos** y, tras una línea,
el **Consolidado de Novedades** con árboles de alertas y bloqueantes. Cada título
de entregable muestra como máximo un icono por tipo de incidencia. No se crean
campos de Interno ni novedades generales: las notas de entregables no se
confunden con Notas Generales.

Las ediciones del modal son temporales y no modifican datos del proyecto.
**📋 COPIAR TODO** copia el HTML editado con listas y énfasis, muestra
**✅ COPIADO** durante dos segundos y limpia la selección. Los fallos de
portapapeles se muestran sin simular éxito. Cerrar y abrir genera un reporte
actualizado; el contenido pegado se sanea y no conserva colores o código activo.
Este reporte es independiente del generador de correo de proyectos cerrados.
Comprobaciones enfocadas: `npm run verif:tym-correo` y `npm run verif:tym-cierre`.

Los entregables, actividades, nombres y pesos de etapas se guardan automáticamente
en **localStorage**, bajo `timia_plan_configs`, reutilizando la estructura anidada
de proyectos cerrados (`label`, `activities`, `etapas`, `peso`). Se conservan al
salir, cambiar de proyecto o recargar, sin agregar semanas ni un cronograma a T&M.
Los campos adicionales son el `id` opcional de actividad, que conserva el vínculo
con las tareas existentes al renombrarlas, y `responsableId` opcional
en cada entregable, actividad y etapa T&M para identificar a su dueño por id.
Entregables y etapas también guardan su `estado`; el de las actividades reutiliza
el seguimiento existente, sin duplicarlo en la estructura.
El campo `resp` de los cronogramas conserva su significado Timia/BBVA/mixto.

El detalle T&M presenta tres niveles: tarjeta blanca de **Entregable**, rama de
**Actividad** con guía ámbar y lista de **Etapas** con divisores. **Agregar
entregable** permite escribir una **Descripción** opcional, visible como subtítulo
bajo el nombre, incluso con la tarjeta plegada. **Editar** abre un borrador:
cancelar o cerrar con Escape no guarda sus cambios. Una descripción vacía no
genera un subtítulo.

### Eliminación lógica y cierre jerárquico T&M

**Eliminar** está disponible para entregables, actividades y etapas con los
mismos permisos de edición de cada elemento. Siempre solicita confirmación:
cancelar no guarda cambios. Se escribe `visible: false`, sin borrar el registro,
su historial, comentarios ni enlaces. Los elementos nuevos usan `visible: true`;
en registros antiguos la ausencia del campo equivale a visible.
La acción solo aparece cuando puede ejecutarse: las etapas Finalizadas y los
padres con hijos pendientes no muestran Eliminar. El diálogo pregunta únicamente
si se quiere eliminar el elemento; el guardado central vuelve a validar por si
la estructura cambió mientras estaba abierto.

Los elementos eliminados desaparecen de Tareas Activas, Histórico (también de su
contexto ampliado), correo, Kanban e indicadores. Ocultar un padre oculta toda
su rama sin modificar los datos de sus hijos. No se ofrece restauración.
Las tarjetas vinculadas se conservan como ocultas para no destruir su evidencia;
no permiten escrituras ni movimientos desde una vista obsoleta.

Una **actividad** solo puede cerrarse o eliminarse si todas sus etapas están
Finalizadas o eliminadas. Un **entregable** requiere que todas sus actividades
estén Finalizadas o eliminadas; tenerlas al 100% no sustituye su estado.
Los contenedores vacíos sí pueden cerrarse o eliminarse. La validación considera
todos los hijos, incluso los de otro responsable fuera del filtro actual.
Los padres siguen cerrándose manualmente, sin cascadas ni recálculos de avance.
Los cierres heredados no se reabren automáticamente.

Los estados operativos de actividades y entregables se derivan de abajo hacia
arriba. Se ignoran hijos eliminados y Finalizados: si alguno de los restantes
está En Progreso, el padre queda En Progreso; si todos están en Revisión, queda
en Revisión; las demás mezclas quedan en Backlog. Sin hijos operativos conserva
su estado. Un padre Finalizado nunca se recalcula. La UI presenta estos estados
como solo lectura y muestra **Finalizar** únicamente cuando el cierre manual es
válido; no se pueden mover padres desde los tableros.

Una etapa **Finalizada** sigue siendo completamente de solo lectura y no se
puede eliminar. Sí puede quedar oculta al eliminar su actividad o entregable,
sin cambiar su propia bandera, fecha o justificación.
Las etapas eliminadas no aportan peso al total ni al peso sugerido de nuevas
etapas. No se redistribuyen pesos; si los restantes no suman 100%, se conserva
la advertencia de distribución.

Todos los formularios de alta preseleccionan **Backlog**, sin una opción vacía
de estado. Un developer queda autoasignado y ve el responsable como dato fijo
en altas, jerarquía y actualización de avance; nunca necesita un selector.
Los perfiles de gestión conservan la reasignación. Editar conserva el estado actual.
Comprobaciones enfocadas: `npm run verif:tym-visible` y
`npm run verif:tym-detalle`.

**Notas** permite consultar las notas locales de un entregable y editarlas si se
puede editar ese entregable. Son texto independiente del historial de avance y de
los comentarios del Kanban. En Reporte Histórico se muestran directamente, sin
controles. Las descripciones y notas admiten enlaces HTTP/HTTPS, tanto directos
como `[texto](https://ejemplo.com)`, sin interpretar HTML del usuario.

**Ver detalle** reutiliza la tarjeta vinculada para consultar comentarios,
enlaces seguros y evidencia desde Kanban, Tareas Activas y Reporte Histórico.
En Tareas Activas conserva los permisos de comentar y adjuntar del Kanban; en
Histórico es estrictamente de solo lectura. Los cambios se reflejan en todas las
vistas porque no se crean copias de comentarios o enlaces.

El **Nombre** de una etapa utiliza **TipTap** con párrafos, negrita, cursiva,
subrayado, listas y enlaces HTTP/HTTPS, además de deshacer/rehacer. El formato
se conserva al editar y consultar, también en Reporte Histórico. No admite
imágenes, tablas, código HTML arbitrario ni estilos externos. El HTML se sanea
con DOMPurify al guardar y mostrar; se conserva aparte en `nombreHtml`, mientras
`label` contiene texto plano para tarjetas y otras referencias. Los nombres
antiguos se tratan como texto literal, aunque contengan etiquetas.

Las etapas nuevas registran su fecha de creación (`creada`) y muestran fecha
`YYYY-MM-DD` y antigüedad en días naturales; el contador se refresca mientras la
vista permanece abierta. Las antiguas sin fecha muestran **Sin fecha registrada**,
sin asignarles una fecha ficticia. Estos metadatos **no son fechas de entrega ni
añaden cronograma**. `descripcion`, `notas`, `creada` y `alerta` son campos opcionales
exclusivos de la estructura T&M local.

Cada etapa nueva también exige **Fecha de inicio**, inicialmente el día local
del registro, y permite **Fecha fin** opcional, nunca anterior al inicio. Ambas
se guardan como `YYYY-MM-DD` (`inicio`, `fin`), sin desplazamientos de zona horaria.
La antigüedad continúa contando desde el registro original, no desde el inicio
editable. Para etapas antiguas se usa el día local de `creada` como inicio si
existe; si no, se muestra **Sin fecha de inicio** y se pide al editar.

**Finalizar una etapa es irreversible.** Desde cualquier formulario, selector o
movimiento de tablero se exige una **justificación de finalización** con TipTap.
Al confirmar se guardan juntos el estado, el HTML saneado en
`justificacionCierreHtml` y la fecha local de hoy en `fin`, reemplazando el fin
previo. El inicio no puede ser posterior al cierre; si no hay inicio ni creación
utilizable, se solicita registrar el inicio antes de finalizar. Cancelar no cambia
la etapa. El guardado central también valida estas reglas y protege los cierres
frente a formularios/tarjetas obsoletos y reintentos.

Una etapa finalizada es de **solo lectura**: no se mueve, edita, reasigna, cambia
de peso ni elimina; sus comentarios y enlaces vinculados solo se consultan.
La justificación se muestra en detalle e Histórico y en el correo únicamente si
la etapa cumple sus filtros. Etapas ya finalizadas sin evidencia se conservan
bloqueadas con **Cierre anterior sin justificación registrada**, sin inventar
fechas ni permitir reapertura. El cierre no modifica porcentajes ni cierra padres.

Al seleccionar **Revisión** en una etapa aparecen dos campos obligatorios:
**Tipo de incidencia** (Alerta/Bloqueante, sin preselección) y **Justificación**.
El formulario, el selector de la fila y el Kanban T&M aplican la misma regla;
los cambios rápidos abren una confirmación antes de guardar. Cancelar no cambia
el estado. Fuera de Revisión se ocultan el aviso y los campos, pero se conserva
el detalle para una revisión posterior. Una revisión antigua sin ambos datos
se identifica como **Revisión pendiente de completar**, sin inventar su tipo
ni bloquear la consulta o los cambios ajenos a esa etapa.

Actividades y entregables muestran contadores de **Alertas** y **Bloqueantes**
calculados sobre las etapas visibles del filtro actual. El acento es rojo si hay
un bloqueante, ámbar si solo hay alertas y neutro sin incidencias activas. Solo
cuentan incidencias completas de etapas en Revisión; los registros pendientes
se indican aparte. Esta criticidad no sustituye el estado del padre, no cambia
pesos o avances y no es un semáforo de cronograma.

Eliminar no redistribuye los pesos restantes: si dejan de sumar 100%, se
conserva el aviso existente sin cambiar el avance. Los errores de guardado
mantienen los datos visibles pendientes y ofrecen **Reintentar guardado**,
sin crear duplicados. Se conservan las tarjetas, comentarios y enlaces como
evidencia aunque la rama ya no se proyecte en las vistas.

Esta estructura es **exclusiva de este navegador**: su backend está pendiente.
No se envía en los snapshots de configuraciones cerradas ni se reemplaza al cargar
datos remotos. No modifica `public/db.json` ni se comparte entre dispositivos.
Los fallos de lectura o guardado se muestran en pantalla; los datos inválidos no
se sobrescriben automáticamente.

El alcance depende de los **permisos del rol efectivo en el proyecto**, incluidas
las asignaciones de Gestionar equipo:

- **Participante T&M:** con `tym.work.participate` puede ser responsable. Los
  permisos `*_own` limitan las acciones a sus elementos y muestran los
  contenedores ajenos necesarios como contexto.
- **Consulta ampliada:** `tym.work.view_all` habilita **Visualizar trabajo de**
  y Panorama General con todos los integrantes T&M activos. Consultar a todos no
  concede edición; cada acción sigue validando su permiso `own` o `any`.
- **Panorama General:** muestra todas las ramas una sola vez, sin edición de
  estructura o avance. `tym.assign` permite cambiar responsables incluso ya
  asignados. Reporte Histórico nunca permite editar o reasignar.

Los elementos nuevos se preasignan al integrante de la vista actual y comienzan
en Backlog; se puede elegir otro estado antes de crearlos. Cancelar no guarda nada. Un responsable
distinto en una etapa no cambia el de su actividad ni concede acceso a su avance.
Los contadores incluyen los contenedores visibles de contexto. La suma de pesos
corresponde a todas las etapas de la actividad, aunque el filtro oculte algunas.

### Permisos T&M configurables

Las capacidades T&M se resuelven desde la matriz de **Roles y Permisos**, no
desde nombres fijos como developer o líder técnico. `tym.access` es la puerta
obligatoria: sin ella no aparece **Planeación → Dashboard T&M** y las URLs
directas al Dashboard, proyecto abierto o alta inicial muestran **Sin acceso**.

La matriz separa consulta, Dashboard, participación como responsable, Panorama
General, Kanban, Histórico, correo, creación, edición, borrado lógico, avance,
estado, incidencias, finalización, reasignación y documentación. Las operaciones
mutables tienen alcance `own` (propio) y `any` (cualquier integrante); `any`
incluye lo propio. `tym.work.participate` determina quién aparece como
responsable asignable, permitiendo perfiles personalizados como QA o Analista.
Un rol de coordinación puede recibir seguimiento global y `tym.assign` sin
tener que llamarse `tech_lead`.

Esta fase aplica el catálogo en el frontend. En modo API, las escrituras siguen
requiriendo además los permisos genéricos que protege el servidor
(`plan.edit_progress` y los `tasks.*` correspondientes); Roles y Permisos muestra
esa compatibilidad. La protección frente a llamadas directas y la persistencia
de la estructura T&M en servidor quedan para la fase de backend.
Las asignaciones antiguas por nombre se reconocen solo si identifican de forma
inequívoca a un developer del proyecto; los demás elementos quedan Sin asignar.

**Actualizar avance** mantiene porcentaje e historial por actividad en
`timia_tym_planes`, con su sincronización actual si la API está activa. Las
actividades nuevas nacen con avance 0% y seguimiento usando el mismo id de la
estructura. Las actividades locales anteriores **Sin seguimiento** lo inicializan
al guardar su primer avance o cambiar su estado, no al consultarlas. Los pesos de etapas no recalculan
el avance ni se agregan avances independientes para entregables o etapas.

Editar una vista personal conserva los elementos de las otras personas. Si falla
alguna escritura, se conserva la edición visible y se ofrece **Reintentar guardado**;
el selector de persona se bloquea mientras hay cambios pendientes. La estructura
y el seguimiento, junto con las tarjetas vinculadas, no constituyen una transacción atómica.
Estos controles delimitan la experiencia del frontend: el aislamiento real de
lecturas y escrituras por persona en el servidor continúa pendiente. No se
modifican permisos de otros módulos ni de proyectos cerrados.

Comprobación enfocada: `npm run verif:tym`.

### Estados y tablero Kanban

Entregables, actividades y etapas usan **Backlog**, **En Progreso**, **Revisión** y
**Finalizado**, el mismo catálogo del tablero de proyectos cerrados. Cada elemento
tiene su propio estado: cambiarlo no actualiza padres, hijos ni hermanos. Estado
y porcentaje son independientes, incluso al crear una actividad en **Finalizado** con
avance inicial 0%.

Al abrir un proyecto T&M se reconcilian sus tarjetas: una por nodo,
identificadas como **Entregable T&M**, **Actividad T&M** o **Etapa T&M**, con el
responsable individual y el contexto de la rama. Se reutiliza
`timia_kanban_tasks`, con un vínculo mínimo `tym: { tipo, nodoId }` y el proyecto
existente; no se agregan claves, cronogramas ni fechas de entrega ficticias.
La reconciliación es idempotente y conserva comentarios y enlaces.

La pestaña **Kanban T&M** muestra únicamente tarjetas de etapas y sus contadores
por columna. Cada tarjeta identifica su **Entregable** y **Actividad**, incidencias
y tiempo en el estado. Permite arrastrar o utilizar el selector de estado, con
acceso al detalle para comentarios y enlaces según los permisos actuales.
Los nombres en las tarjetas son texto plano; su detalle muestra el formato.
Los entregables y actividades se cierran **manualmente en Tareas Activas**:
finalizar sus etapas nunca cierra padres ni modifica porcentajes. Sus tarjetas
anteriores, incluidos comentarios y enlaces, se conservan almacenadas aunque
no se representen como post-its. No crea elementos libres ni cambia la jerarquía.
El tablero de proyectos cerrados no muestra ni reconcilia tarjetas T&M, pero
las conserva al guardar cambios en sus propias tarjetas. No se han migrado ni
borrado las tarjetas existentes ni creado una nueva clave de almacenamiento.

Cambiar el estado de una **etapa** en Tareas Activas actualiza su tarjeta;
moverla de columna o usar su selector actualiza el elemento del proyecto, también
si ambas pantallas están montadas. Los estados de actividades y entregables se
sincronizan como proyecciones derivadas y no se mueven desde el tablero.
El movimiento requiere `tasks.update_status`, acceso
al proyecto y capacidad de editar ese trabajo T&M. Un developer solo mueve sus
propias tarjetas, aunque tenga consulta ampliada. Los nodos sin asignar no son
trabajo de otro developer. Nombre, jerarquía, responsable y eliminación de
tarjetas vinculadas se gestionan desde el proyecto, no desde el tablero.
**Reporte Histórico** permanece de solo lectura, incluido su detalle de tarjeta,
y los contadores de estado del
Dashboard T&M siguen considerando únicamente actividades.

Los registros anteriores se migran conservando IDs, porcentaje e historial:
**En curso → En Progreso**, **Finalizada → Finalizado**, **En espera / No se
requiere → Backlog**. Entregables y etapas sin estado comienzan en Backlog, así
como actividades locales sin seguimiento. La migración no crea movimientos
ficticios ni deduce un estado a partir del porcentaje. Las antiguas tareas No se
requiere dejan de excluirse de los cálculos que utilizaban esa exclusión.
El alta inicial de tareas también exige el estado del bloque cuando crea un
entregable nuevo; agregar tareas a un bloque existente no modifica su estado.

La jerarquía continúa siendo local a este navegador. La sincronización existente
de tarjetas con la API no equivale a compartir esa jerarquía entre dispositivos:
si llega una tarjeta sin su estructura local, se muestra una advertencia y no se
permite actualizar su origen ni reconstruirlo parcialmente a partir de ella.
La API y sus controles de autorización no se modifican.

Comprobación de integración: `npm run verif:tym-tablero`.

## Dashboard T&M

En **Planeación → Dashboard T&M** (`/dashboard-tym`) se muestran los proyectos
abiertos activos accesibles al usuario, con tarjetas por proyecto, filtros de
proyecto y developer, contadores de estructura, actividades por estado y último
movimiento del seguimiento. No calcula avance esperado, cronograma, desviación,
riesgo ni semáforos, ni agrega tarjetas de Avance real o Tareas cerradas.
El dashboard anterior se mantiene sin cambios.

En **Admin → Roles y Permisos → Proyectos T&M** se administran:

- **Ver Dashboard T&M** (`tym.dashboard.view`): acceso a la nueva pantalla. Su entrada
  solo aparece si además existe al menos un proyecto T&M accesible con ese permiso.
  No elimina el acceso previo al detalle del proyecto desde otras pantallas.
- **Ver todos los desarrolladores** (`tym.developers.view_all`): habilita filtros por
  persona y Panorama General en dashboard y detalle. Sin él solo se ve lo propio.

Developer recibe acceso al dashboard y consulta propia por defecto; PM, LT y gerente
reciben ambos permisos. Se respeta el rol efectivo de cada proyecto y las matrices
guardadas, incluidos roles personalizados. El administrador de plataforma no gana
permisos operativos por su rol global. El gerente conserva todos los permisos,
según la regla existente de la matriz.

Si un usuario gestiona un proyecto y en otro es developer, el filtro ampliado solo
se aplica donde tenga permiso; las demás tarjetas siguen en **Mi trabajo**.
Los contadores del dashboard excluyen ancestros ajenos de contexto, y los estados
y el último movimiento solo consideran actividades del alcance, no actividades
ajenas que contienen una etapa propia. Los elementos Sin seguimiento se distinguen
sin inventar datos. Los fallos de lectura se muestran por proyecto y excluyen ese
proyecto del total, identificando el resumen como parcial.

Son **permisos de frontend** en esta entrega: se reutiliza el guardado actual de
la matriz, pero el catálogo de la API y su aplicación en servidor no se modifican.
La estructura sigue siendo local; consultar, filtrar o navegar no crea registros.
Comprobación enfocada: `npm run verif:dashboard-tym`.
