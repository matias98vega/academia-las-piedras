# Academia Las Piedras — contexto para Claude

App de escritorio para **Academia Las Piedras**, academia de manejo en Las Piedras (Canelones, Uruguay).
La usa la coordinadora en una notebook con **Windows**. El dueño del proyecto es Matías (GitHub: `matias98vega`), repo público.
Toda la interfaz, los textos y los mensajes están en **español rioplatense** (voseo: "Agregá", "Elegí").

## Qué hace

- **Alumnos** identificados por **cédula** (CI uruguaya, con dígito verificador). Se buscan por CI o nombre.
- **Cursos por categoría**: un alumno puede hacer auto (A, B) y moto (G1, …) a la vez. Cada curso tiene sus clases contratadas, su numeración y su progreso.
- **Puntuaciones por clase**: escala 1–10 de a 0,5. "—" o "/" en la planilla de papel = ese ítem no se practicó ese día ("2/5" en papel significa 2,5).
- **Envío por WhatsApp sin API**: se abre un link `wa.me` / `web.whatsapp.com` / `whatsapp://` con el texto ya escrito. La coordinadora revisa y envía. El email quedó afuera pero el sistema de canales es extensible (`src/main/channels.ts`).
- **Plantillas de mensaje** con `{variable}` y bloques opcionales `[[...]]` (se omiten si alguna variable de adentro está vacía). Tipos: lesson, appointment, exam, reminder, payment, permit, exam_passed.
- **Módulos que se prenden y apagan** sin perder datos (Configuración → Módulos):
  - **Agenda**: clases y pruebas (teórico+práctico o solo práctico), una columna por instructor, vehículo según categoría, horarios por día, recordatorios de hoy y de mañana.
    - **Faltas ("no vino")**: en un turno que ya pasó, "No vino…" (clic derecho o detalle) lo marca `no_show` y pregunta si descuenta la clase (`no_show_charged`; el valor de entrada está en Configuración → Agenda y horarios, `noShowChargesClass`). Las faltas descontadas suman en `Course.done` y se informan en `Course.missed`; las pruebas no descuentan. "Quitar la falta" lo vuelve a agendado. Contador de faltas en la ficha y en la lista de alumnos.
    - **Disponibilidad de instructores** (Configuración → Disponibilidad, o tocando el nombre del instructor arriba de su columna en la Agenda): ausencias por fechas o de cada semana (ej. no trabaja los sábados), todo el día o unas horas, con motivo (tabla `instructor_absences`, `Repo.absenceSave`). En la Agenda se ven como una franja rayada que tapa esos horarios (tocarla la edita); al agendar, el instructor aparece "no está" y el repo rechaza el turno (`absenceAt` / `absenceMessage` en `src/shared/agenda.ts`, también en las series). Al cargar una ausencia avisa si ya tenía clases en ese tiempo (`absenceClashes`), pero deja guardar. Esas clases quedan marcadas en la Agenda (borde naranja e ícono) y aparecen en el panel **"Clases para reagendar"**, el primero de la columna y abierto de entrada (`Repo.appointmentsInAbsences`, de hoy en adelante), con "Reagendar" (abre la edición del turno).
    - **Turnos que se repiten**: en "Agendar clase" (nuevo, no en pruebas), "Repetir: Cada semana" con los días de la semana y durante cuántas semanas (`weeklyDates` en `src/shared/agenda.ts`). Vista previa de las fechas: las que chocan quedan tachadas y no se agendan; las demás se pueden sacar tocándolas. Se crean todas o ninguna (`Repo.appointmentSaveSeries`) y "Guardar y avisar" manda una sola confirmación con todas las fechas (`appointmentSeriesMessage`: {dia} = "martes 02/12, 09/12 y 16/12", "tu clase" pasa a "tus clases").
    - **Instancias de prueba** (Configuración → Instancias de prueba, lista `exam_instances` del `CatalogEditor`): como se anotan en la pizarra de la academia. Sigla (`name`), qué significa (`description`) y qué rinde (`examMode`). De fábrica: Pv (primera vez), Pv/St (primera vez sin teórico), RP/Prac (repite práctico), RP/Teo (repite teórico), PD/Prac (pendiente práctico). Al agendar una prueba se elige la instancia (obligatoria si hay alguna activa), con una ayuda de cómo le fue en la última; el `examMode` sale de la instancia (`Repo.writeAppointment`). Si `examInstanceId` no viene (cambios rápidos), se conserva. Se ve como etiqueta (`ExamInstanceBadge`) en Pruebas, el detalle del turno, el bloque de la Agenda y la ficha.
    - **Pruebas** (`/pruebas`, Ctrl+8, `pages/exams.tsx`): la pizarra de la pared. Las pruebas agendadas que todavía no tienen resultado, juntas por fecha, con hora, nombre y la etiqueta de la instancia. Al cargar el resultado sale de la lista.
    - **Sin próxima clase**: tarjeta plegable en la Agenda con los alumnos activos que tienen clases contratadas sin usar y ningún turno agendado en esa categoría (`studentsWithoutNextClass` en `src/shared/agenda.ts`), con su teléfono y "Agendar".
    - **Resultado de la prueba**: en una prueba que ya pasó, "Cargar el resultado" (clic derecho, detalle, ficha o la tarjeta "Pruebas" de la Agenda, que solo aparece si hay pruebas pasadas sin resultado). Aprobó: felicitación por WhatsApp (plantilla `exam_passed`) y opción de finalizar al alumno. No aprobó: se guarda qué parte (teórico/práctico/los dos) y **no se reagenda** (primero suele tomar más clases; se ofrece "Sumar clases"). La próxima prueba sale sola como "solo práctico" si el teórico ya lo aprobó (`nextExamMode`). El % de aprobados está en Estadísticas (ya no en la Agenda).
  - **Permisos**: vencimiento del permiso de práctica (certificado médico + 180 días, aviso 20 días antes).
  - **Pagos y paquetes**: paquetes con precio por categoría y clases sueltas con precio por clase; cada contratación guarda nombre y precio del paquete (cambiar el catálogo no altera lo vendido); pagos, saldo, deudores y recordatorio de pago.
- **Envíos pendientes** (módulo `sends`): la pantalla `/envios`, su badge y la columna "Notificación" de Alumnos. Apagado, el envío de cada clase sigue funcionando desde la ficha.
- **Ficha en PDF** (ficha del alumno → "⋯" → Ficha en PDF): datos, avance del curso, la planilla de notas (una fila por clase, una columna por ítem) con promedios, las pruebas y, si se comparten, los comentarios del instructor. Del curso que se está viendo. El HTML lo arma `studentSheetHtml` (`src/shared/student-sheet.ts`, con datos de `Repo.studentSheet`) y el main lo convierte con `printToPDF` en una ventana oculta (`htmlToPdf` en `src/main/api.ts`); A4 apaisado, se elige dónde guardarlo y el aviso trae "Abrir".
- **Para hacer** (`/para-hacer`, primera del menú, Ctrl+1, con el total como contador): todo lo pendiente en un lugar, cada cosa con su botón para resolverla. En orden: clases para reagendar (caen en una ausencia y todavía no empezaron), resultados de pruebas, recordatorios (hoy y el próximo día hábil), avisos de permiso, resúmenes de clase sin mandar, confirmaciones (próximas 2 semanas), felicitaciones, pagos por recordar (sin aviso en 7 días) y alumnos sin próxima clase. Lo arma `Repo.todoList` (tipo en `src/shared/todo.ts`) respetando los módulos apagados; la pantalla es `pages/todo.tsx`. El orden de las secciones y cuáles se destacan en naranja se eligen en Configuración → Para hacer (arrastrando, con un switch "Destacar"; `settings.todoSections`, `todoSectionsOrder`, y `TODO_SECTION_META` en `components/todo-sections.tsx`). Atajos de fábrica (en el orden del menú): Ctrl+1 Para hacer, Ctrl+2 Alumnos, Ctrl+3 Agenda, Ctrl+4 Pruebas, Ctrl+5 Permisos, Ctrl+6 Pagos, Ctrl+7 Envíos, Ctrl+8 Resumen del mes, Ctrl+0 Configuración, F1 Ayuda, Ctrl+K buscar, Ctrl+B menú, Alt+← volver.
- **Atajos de teclado configurables** (Configuración → Atajos de teclado, `components/shortcut-settings.tsx`): las acciones y sus atajos de fábrica están en `SHORTCUT_ACTIONS` (`src/shared/shortcuts.ts`); lo cambiado se guarda en `settings.shortcuts` (id → combinación, null = sin atajo) y `resolveShortcuts` / `useShortcuts` dan el atajo actual. El Layout escucha las teclas con `comboFromEvent` (usa `e.code`, así no depende del teclado). Para grabar uno se toca y se aprieta la combinación (Esc cancela); tiene que llevar Ctrl o Alt, o ser F1…F12, y no puede ser Ctrl+C/V/X/A/Z… (`shortcutProblem`). Si ya era de otra acción, se le quita. Los tooltips del menú, el buscador y la Ayuda muestran los atajos actuales. Una pantalla nueva del menú: sumarla a `SHORTCUT_ACTIONS`.
- **Ayuda** (`/ayuda`, F1, en el menú arriba de Configuración, `pages/help.tsx`): cómo hacer cada cosa, en secciones como Configuración (las de un módulo apagado se ocultan), con capturas en modo oscuro (`src/renderer/src/assets/help/*.webp`, se tocan para verlas en grande). Las capturas se sacan de la app de desarrollo con los datos de prueba (ventana de 1280×820, recortadas al panel; sin la marca "desarrollo"). **Si cambia una pantalla o un flujo, actualizar el texto y la captura.**
- **Estadísticas** (módulo `stats`; grupo del menú con título "Estadísticas", `NavSection` en `components/layout.tsx`; colapsado queda una rayita que separa sus íconos). Gráficos con **Chart de shadcn** (recharts 3) y piezas comunes en `components/stats.tsx`; colores `--chart-1…5` en `index.css`. Lo de pruebas/faltas depende del módulo Agenda y "Cobrado" del de Pagos.
  - **Resumen del mes** (`/estadisticas/mes`, Ctrl+7, `SummaryPage`, `Repo.monthSummary`): clases por instructor (para pagarles) con horas, clases por día, uso de vehículos (turnos pasados sin cancelados ni faltas), alumnos nuevos, pruebas, faltas y lo cobrado. `/resumen` redirige acá.
  - **Resumen del año** (`/estadisticas/anio`, `Repo.yearSummary`): gráfico mes a mes que cambia según la tarjeta que se toque, clases por instructor y por categoría, pruebas aprobadas/no aprobadas por mes.
  - **Resumen general** (`/estadisticas/general`, `Repo.overallSummary`): desde el primer dato; alumnos activos/finalizados, clases por mes (al menos 12 meses), alumnos por categoría, clases promedio hasta aprobar, año por año.
- **Barra de título propia** (`TitleBar` en `components/layout.tsx`): la ventana se crea con `titleBarStyle: 'hidden'` + `titleBarOverlay` (`src/main/index.ts`). La app dibuja el nombre (centrado sobre el menú) y el buscador (Ctrl+K); los botones de minimizar/maximizar/cerrar los dibuja Windows con los colores que manda el renderer al cambiar el tema (`IPC_TITLEBAR`, `bridge.setTitleBarColors`). La franja es zona de arrastre (`app-region: drag`); todo lo que se toque ahí va con `[-webkit-app-region:no-drag]`. Se dejan ~140 px a la derecha para los botones. Windows 11 redondea las esquinas sola cuando la ventana no está maximizada.
- El panel principal reserva siempre el lugar de la barra de scroll (`scrollbar-gutter: stable` en `<main>`), así el contenido no se corre al pasar de una pantalla con scroll a una sin.
- **Diseño general** (como el sidebar "inset" del dashboard de shadcn): el fondo de la ventana es `--sidebar` (barra de título y menú) y el contenido va en un **panel flotante** con bordes redondeados (`rounded-xl border shadow-sm`). El panel tiene una cabecera (h-12): botón para colapsar el menú (Ctrl+B), "Volver" y el breadcrumb de la pantalla (`PageHeader breadcrumb` lo manda ahí con un portal, `CrumbSlot`); sin breadcrumb, el nombre de la sección (`sectionTitle`). Arriba del menú va el logo grande y centrado (chico al colapsar). La pantalla actual del menú se marca con una pastilla del color principal (como "Quick Create" de shadcn); "Alumnos" también queda marcado en la ficha y al cargar una clase (prop `also` de `NavItem`). Los encabezados de tabla tienen fondo `bg-muted/50` (`ui/table.tsx`); una columna fija (`sticky`) en el encabezado usa ese mismo tono mezclado con la tarjeta.
- **Navegación**: botón "Volver" en la cabecera del panel (también Alt+← y el botón "atrás" del mouse); al volver, el scroll queda donde estaba (se guarda por entrada del historial en `components/layout.tsx`). Breadcrumb de shadcn en las pantallas internas (`PageHeader breadcrumb`). **Ctrl+K** abre la paleta de búsqueda (`components/command-palette.tsx`): alumnos y pantallas.
- Componentes shadcn en uso además de los básicos: Command (paleta y selector de alumno tipo combobox), ToggleGroup (opciones tipo botón; `TOGGLE_ON_PRIMARY` para el seleccionado con el color principal), Accordion (paneles de la Agenda, uno abierto a la vez), Chart (estadísticas), Skeleton (`PageSkeleton`, aparece a los 150 ms), Empty (estados vacíos), InputGroup (buscador), Kbd (atajos), Breadcrumb.
- **Scroll suave** (Configuración → Apariencia, `smoothScroll`, prendido por defecto): la ruedita del mouse desliza en vez de saltar (`lib/smooth-scroll.ts`, `useSmoothWheel` en el Layout): curva ease-out de 320 ms; mientras desliza, el resto de píxel se dibuja con `translate` en el contenido para que no haya saltitos en monitores de 144/165 Hz. No toca touchpad, teclado, barra ni Ctrl+ruedita.
- **Listas ordenables** (ítems, instructores, tipos de clase, categorías, vehículos): se reordenan arrastrando la manija ⠿ (`components/catalog-editor.tsx`, con @dnd-kit; también con teclado: espacio + flechas).
- **Paginación** en las tablas largas (Alumnos, Deudores, Permisos, Envíos pendientes): barra siempre visible (como la tabla de shadcn), 25 filas por defecto, con "Filas por página" (se recuerda por lista) y la página se mantiene al volver de una ficha (`components/table-pagination.tsx`, `usePagination` + `TablePagination`).
- **Avisos (toasts)**: sonner, que es lo que shadcn recomienda para los componentes Radix (el Toast de Radix está deprecado; el "Toast" nuevo de shadcn es para la variante Base UI). Con el movimiento de ese Toast (override en `index.css`: entra desde 150% con curva cubic-bezier(0.22, 1, 0.36, 1), los de atrás se achican 10% cada uno, al cerrarse caen). Se anima aunque Windows tenga "reducir movimiento" (sonner lo apagaba del todo).
- Menús contextuales (clic derecho) en todos lados, date pickers de shadcn (el calendario grande de la agenda es propio y queda así), modo oscuro, botón "Copiar" opcional (oculto por defecto).
- **Datos de prueba**: Configuración → Respaldos carga/borra 8 alumnos marcados con la nota interna "Alumno de prueba". Nunca pisan alumnos reales.
- **Licencia por academia** (en preparación; **apagada** mientras `src/main/license-config.ts` esté vacío, y entonces la app funciona como siempre). Cada academia tiene un código de activación (`ABCD-EFGH-JKMN`); la app lo canjea una vez por computadora contra el servidor de licencias (`server/`, Cloudflare Worker + D1, ver `server/README.md`) y guarda una licencia firmada con Ed25519 en `licencia.json` (carpeta de datos, **no** en la base, para que no viaje en los respaldos), atada al id de la computadora. Reglas y formato en `src/shared/license.ts` (`computeLicenseView`); guardar, verificar y renovar (al abrir y cada 12 h) en `src/main/license.ts`; interfaz en `components/license.tsx` (`LicenseGate`: pantalla de activación cuando no hay licencia, y `LockScreen` cuando está bloqueada; `LicenseBanner` arriba del panel antes de que se bloquee; Configuración → Licencia). **Si no se paga, se bloquea**: vencido `paidUntil` hay 7 días de gracia con aviso y después la app queda bloqueada hasta pagar (la app lo calcula con las fechas de la licencia, aunque no se conecte). También se bloquea si pasa 30 días sin verificar o si el reloj se atrasó (`lastSeen`). Sin licencia no hay plazo: pide el código al abrir aunque ya tenga datos (instalación nueva, computadora liberada o Las Piedras al recibir la versión con licencias: hay que darle el código antes de publicarla). Bloqueada, el main solo atiende `LICENSE_BLOCKED_METHODS` (pagar, verificar, activar y **exportar un respaldo**: los datos son de la academia). Si paga durante la gracia, el mes sigue desde el vencimiento anterior (la gracia no es gratis); si vuelve después de suspendida, desde el día del pago (`extendPaidUntil`); cada cobro se registra una vez (tabla `payments`). Una computadora por academia (la base es local). Prueba de 30 días sin tarjeta al darla de alta en el panel (`trialDays`); una por academia: el alta avisa (409) si ya hay una con el mismo celular, RUT (opcional) o nombre. Cobro por Mercado Pago (suscripción) en `server/src/mercadopago.ts`, con lo que falta verificar contra la documentación marcado "VERIFICAR". Tests de punta a punta (servidor + app, firmas reales, D1 de mentira sobre sql.js) en `tests/license.test.ts`.

## Stack

- Electron + electron-vite + Vite + React 19 + TypeScript.
- Tailwind v4 con tema shadcn/ui (paleta **neutral**, grises puros como el dashboard de shadcn). Primario: casi negro en claro y casi blanco en oscuro (el azul del logo `#10284c` quedaba fuera de tono); acento `--brand-orange` `#dc712d`. En oscuro, panel `oklch(0.145 0 0)` sobre fondo `oklch(0.205 0 0)`. Fuente Inter local (`@fontsource-variable/inter`).
- Radix (dialog, select, tabs, switch, popover, context-menu, dropdown…), react-day-picker 9, sonner, lucide-react, react-router (HashRouter).
- **sql.js** (SQLite en wasm) en el proceso main. Base: `%APPDATA%\Academia Las Piedras\academia.db`. Escritura atómica (tmp + rename). Configuración, catálogos y plantillas viven en la base, así que los respaldos los incluyen.
- electron-builder (NSIS) + electron-updater (proveedor GitHub): descarga sola y se instala en silencio al cerrar la app.

## Estructura

```
src/shared/     tipos (types.ts), API tipada (api.ts), formato/validación (format.ts),
                fechas y agenda (agenda.ts), plantillas y mensajes (message.ts)
src/main/       db.ts (Store + MIGRATIONS), repo.ts (toda la lógica de datos),
                api.ts (conecta los métodos IPC), demo.ts, backup.ts, updater.ts, channels.ts
src/renderer/src/
  pages/        alumnos, ficha del alumno, cargar clase, enviar, pendientes, configuración
  components/   layout, diálogos, inputs validados (CI, celular, números), ui/ (shadcn)
  modules/      agenda/, permits/, payments/ + index.ts (registro), enabled.ts, types.ts
tests/          vitest: repo.test.ts (base en memoria) y format.test.ts
```

## Convenciones

- **Agregar un método de datos**: implementarlo en `Repo` (`src/main/repo.ts`), declararlo en la interfaz `Api` y en `API_METHODS` (`src/shared/api.ts`), conectarlo en `src/main/api.ts`. El renderer lo llama con `api.metodo(...)`.
- **Cambios de esquema**: agregar una función al final de `MIGRATIONS` en `src/main/db.ts` (se controla con `PRAGMA user_version`; hoy van 11). Nunca editar migraciones ya publicadas. Las FKs a la cédula usan `ON UPDATE CASCADE`.
- **Módulos**: cada `AppModule` aporta entradas de menú (con badge), rutas, secciones de configuración, tarjetas en la ficha del alumno y tipos de plantilla. Envíos y Estadísticas son módulos sin `AppModule` (están fijos en `layout.tsx` y `main.tsx`, con `OnlyIf` en sus rutas). Para saber si está prendido: `useModuleEnabled` de `modules/enabled.ts` (está separado para evitar ciclos de import).
- **Validaciones**: CI con pesos 2,9,8,7,6,3,4; celular uruguayo `09X XXX XXX`, se guarda con código `598`. Los inputs no aceptan letras donde no corresponde.
- Estilo visual shadcn, transiciones suaves, nada de alerts del navegador (usar diálogos y toasts de sonner).
- **Borrar**: todo borrado pasa por `UNDOABLE_METHODS` (`src/shared/api.ts`): antes se guarda una copia de la base y el aviso trae "Deshacer" (`notifyDeleted` en `lib/undo.ts`), que la restaura solo si no hubo otra escritura después (`Store.undo`). Lo importante pide confirmación con `useConfirm` (`components/confirm.tsx`). Un método nuevo que borre o pise datos va en esa lista. También están ahí los cambios que conviene poder deshacer aunque no borren (cancelar o reactivar un turno, falta, resultado de la prueba, cambios rápidos del turno, finalizar alumno, quitar datos de prueba); su aviso usa `notifyWithUndo`. Cancelar un turno pide confirmación (`cancelConfirmOptions` en `lib/undo.ts`), igual que borrar el resultado de una prueba y quitar los datos de prueba.
- **Plantillas de fábrica** (`builtin`, una por tipo, textos en `FACTORY_TEMPLATES`): no se borran, se restablecen. Las que crea la academia sí se borran.
- **Comentario del instructor**: por defecto es de uso interno (`shareInstructorComment` apagado) y `{comentario}` queda vacío en el mensaje.

## Comandos

```
npm install
npm run dev         # app en modo desarrollo
npm run typecheck   # app (main, renderer) y servidor de licencias
npm test            # vitest
npm run build
```

En modo desarrollo (`!app.isPackaged`) la app usa su propia carpeta de datos, `%APPDATA%\Academia Las Piedras (dev)`, y no la de la app instalada (ver `src/main/index.ts`). Así no se toca la base real y las dos pueden estar abiertas a la vez, porque el bloqueo de instancia única depende de esa carpeta. La base de desarrollo arranca vacía; se cargan datos de prueba desde Configuración → Respaldos.

El instalador de Windows no se arma en Linux (Wine falla); lo arma GitHub Actions.

## Publicar una versión

1. Typecheck, tests y build en verde.
2. Desde `main` y sin cambios pendientes: `npm run publicar:parche` (arreglos) o `npm run publicar:menor` (funciones nuevas). El script (`scripts/publicar.mjs`) sube la versión sin tag, hace el commit "Versión X.Y.Z" y el push. (Antes era una línea de `package.json` que en Windows escribía mal el mensaje.)
3. El workflow **"Publicar versión"** (`.github/workflows/release.yml`, en `windows-latest`) se dispara cuando cambia `package.json`: arma el instalador `Academia-Las-Piedras-Setup-<versión>.exe` y lo sube con `gh release` junto con `latest.yml`.
4. Comprobar: `https://github.com/matias98vega/academia-las-piedras/releases/latest/download/latest.yml` debe mostrar la versión nueva. La app de la academia se actualiza sola al cerrarla y abrirla.

No se usan tags pusheados a mano (el proxy de las sesiones en la nube los bloquea); la versión en `package.json` es lo que dispara la publicación. El workflow `ci.yml` ("Verificación") corre en cada push.

En modo desarrollo la versión se muestra como "vX.Y.Z · desarrollo" (abajo del menú) para no confundirla con la instalada.

`npm audit` avisa de 6 vulnerabilidades moderadas en `minimatch`, pero están todas dentro de `electron-builder` (solo arma el instalador en GitHub). `npm audit --omit=dev` (lo que va dentro de la app) da 0. El arreglo automático baja `electron-builder` a la v24 y rompe más de lo que arregla: no aplicarlo.

## Historial de versiones relevantes

- 0.3.1: auto-actualización silenciosa.
- 0.6.x: módulos (Agenda, Permisos, Pagos), columnas "Debe" y "Notificación", título "Deudores", "Registrar pago" para cualquier alumno.
- 0.7.0: paquetes de clases por categoría y clases sueltas (reemplazan el viejo "Precio por clase").
- 0.7.1: alineación del botón Guardar en Moneda.

## Ideas pendientes (no pedidas todavía)

- Envío por email.
