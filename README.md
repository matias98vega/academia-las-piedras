# Academia Las Piedras · Puntuaciones

App de escritorio para que la coordinadora de Academia Las Piedras (academia de manejo) cargue las puntuaciones de cada clase y se las mande al alumno por WhatsApp a partir de una plantilla.

- Funciona sin servidor y sin internet (salvo para abrir WhatsApp y buscar actualizaciones).
- Los datos quedan en la notebook, con respaldo diario automático y una carpeta extra opcional (Google Drive, OneDrive).
- Se actualiza sola desde las Releases de este repositorio.

**Para instalarla en la notebook de la academia, ver [INSTALAR.md](INSTALAR.md).**

## Funciones

- Alumnos identificados por cédula, con búsqueda por cédula o nombre (sin importar tildes ni mayúsculas).
- Clases contratadas por alumno, que se pueden ir sumando (5, 10, 40…).
- Carga de clase con listas desplegables: número, fecha, tipo, instructor, horas, una nota por ítem (escala configurable, por defecto 1 a 10 de 0,5 en 0,5), "No se practicó" y comentario.
- Ficha con la tabla de puntuaciones (ítems × clases, o con el formato de la planilla en papel).
- Envío por WhatsApp sin API: se abre el chat del alumno con el mensaje ya escrito (WhatsApp Web o la app de Windows). También se puede copiar el texto.
- Plantillas de mensaje editables, con variables y comparación con la clase anterior (↑ ↓).
- Lista de envíos pendientes.
- Cursos por categoría: un mismo alumno puede hacer auto y moto, con clases contratadas, numeración y progreso separados.
- Agenda: calendario mensual y vista del día con una columna por instructor para encontrar huecos. No deja superponer un instructor, un vehículo ni un alumno. Confirmación del turno y recordatorio del día anterior por WhatsApp.
- Datos de prueba que se cargan y se quitan desde Configuración → Respaldos.
- **Módulos** que se prenden y apagan desde Configuración → Módulos (los datos se conservan):
  - **Agenda**.
  - **Permisos de práctica**: vencimiento a 180 días del certificado médico (o fecha manual), avisos y mensaje por WhatsApp.
  - **Pagos**: paquetes de clases con precio por categoría (ej. 10 clases de auto, clase suelta de moto), precio de cada contratación, pagos, saldo, lista de deudores y recordatorio por WhatsApp. El nombre y el precio del paquete quedan guardados en cada contratación: si después cambia el precio del paquete, lo ya vendido no se modifica.
- Modo claro, oscuro o según el sistema.

## Tecnología

Electron + React + TypeScript + Tailwind CSS + componentes de [shadcn/ui](https://ui.shadcn.com) (Radix).
Base de datos SQLite local con [sql.js](https://sql.js.org) (sin módulos nativos).
Instalador NSIS con electron-builder y actualizaciones con electron-updater (GitHub Releases).

```
src/
  main/       proceso principal: base de datos, API, WhatsApp, respaldos, actualizaciones
    db.ts         esquema y migraciones
    repo.ts       consultas (se prueba sin Electron)
    api.ts        funciones que llama la interfaz
    channels.ts   canales de envío (hoy solo WhatsApp)
    updater.ts    actualizaciones automáticas
    backup.ts     respaldos
  preload/    puente seguro entre la interfaz y el proceso principal
  shared/     tipos, formato (cédula, celular, notas) y motor de plantillas
  renderer/   interfaz React
    src/components/ui   componentes shadcn/ui
    src/pages           pantallas
tests/        pruebas (vitest)
```

## Desarrollo

Requiere Node.js 22.

```bash
npm install
npm run dev        # abre la app en modo desarrollo
npm test           # pruebas
npm run typecheck  # tipos
```

## Publicar una versión nueva

```bash
npm run publicar:parche   # 0.1.0 → 0.1.1 (arreglos)
npm run publicar:menor    # 0.1.0 → 0.2.0 (funciones nuevas)
```

Se corre desde `main`, sin cambios pendientes (el script `scripts/publicar.mjs` lo controla). Sube el número de versión en `package.json`, hace el commit "Versión X.Y.Z" y lo empuja a GitHub. La acción **Publicar versión** ve que esa versión todavía no tiene Release, arma el instalador en Windows y la publica. La app instalada la detecta y muestra el botón **Actualizar**.

## Cómo extender

- **Un módulo nuevo:** sumar su id a `MODULE_IDS` y su descripción a `MODULE_INFO` (`src/shared/types.ts`), crear su carpeta en `src/renderer/src/modules/` con una definición `AppModule` (entradas del menú, pantallas, secciones de configuración, tarjetas de la ficha y tipos de plantilla) y agregarla a `MODULES` en `modules/index.ts`. Los componentes que solo necesitan saber si un módulo está prendido usan `useModuleEnabled` de `modules/enabled.ts`.

- **Un ítem, instructor, tipo de clase o categoría nuevos:** desde la app, en Configuración. No hace falta tocar código.
- **Una lista configurable nueva:** agregarla a `CATALOG_KINDS` en `src/shared/types.ts` y crear su tabla con una migración nueva.
- **Un cambio en la base de datos:** agregar una entrada al final de `MIGRATIONS` en `src/main/db.ts`. Nunca editar las anteriores.
- **Una variable de plantilla nueva:** sumarla a `TEMPLATE_VARIABLES` y calcularla en `buildContext` (`src/shared/message.ts`).
- **Email u otro canal:** implementar la interfaz `Channel` en `src/main/channels.ts`. El alumno ya tiene un campo `email` reservado en la base.
- **Una función nueva para la interfaz:** declararla en `src/shared/api.ts` (interfaz `Api` y `API_METHODS`) e implementarla en `src/main/api.ts`.
