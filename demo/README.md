# Demo web

La app entera corriendo en el navegador, para que cualquiera la pruebe desde la web del portfolio
(`/demo/academia/index.html`, botón "Probala en el navegador" en la página del proyecto).

- **Misma interfaz y misma lógica**: el renderer de siempre y el `Repo` de `src/main`, sobre sql.js en el navegador.
  El `Repo` corre en un Web Worker (`worker.ts`), como el proceso main de Electron: así las consultas no frenan la
  pantalla (en el hilo de la página, `todoList` solo tardaba ~40 ms y trababa las animaciones). Atiende cada método de
  la API llamando al `Repo` (con el mismo "Deshacer" de `UNDOABLE_METHODS`) y resuelve aparte lo que en la app hace
  Electron; lo que necesita la página (avisos, imprimir, descargar) lo devuelve como "efectos". `runtime.ts` arma el
  `window.bridge` que en la app pone el preload, le pasa los pedidos al worker y hace esos efectos (y elige el archivo
  al restaurar un respaldo).
- **Datos**: arranca con los datos de prueba (`loadDemoData`), más unos 14 meses de historia (`history.ts`: ~70
  alumnos, clases, faltas, pruebas, pagos con y sin descuento, gastos, depósitos y retiros) para que las estadísticas
  y la contabilidad se vean llenas, con instructores, vehículos y socios inventados, y la academia "Academia Demo". Lo que se carga queda en el
  navegador de cada visitante (IndexedDB) y vuelve a empezar después de 3 días o con "Reiniciar" (arriba a la derecha).
  No hay servidor ni datos compartidos.
- **Sin licencia**: la demo no usa el servidor de licencias ni ningún código de activación (cualquier código que esté en la
  página lo podría leer cualquiera y usarlo en la app instalada). Configuración → Licencia muestra "Academia Demo", sin cargo.
- **Lo que cambia respecto de la app**: WhatsApp no se abre (un aviso muestra el mensaje y se marca como enviado); los PDF
  abren el diálogo de imprimir del navegador; el Excel y el respaldo se descargan; restaurar un respaldo pide el archivo.
  Respaldos automáticos, carpetas, actualizaciones, pagar el abono y liberar la licencia avisan que no están en la demo.
- **Shims** (`shims/`): `node:fs`, `node:path` y `node:crypto` (el PIN usa un hash simple: en la demo no protege nada real)
  y un `Buffer` mínimo que solo ven `src/main/repo.ts` y `src/main/db.ts` (un `Buffer` global rompe recharts).

## Publicarla

```
npm run demo:portfolio                         # arma out-demo/ y lo copia a ../portfolio/public/demo/academia
PORTFOLIO_DIR=C:\ruta\al\portfolio npm run demo:portfolio
```

Después, commit y push en el portfolio (Vercel la publica).

**Automático**: el workflow "Demo del portfolio" (`.github/workflows/demo-portfolio.yml`) lo hace solo cada vez que termina bien "Publicar versión" (o a mano desde Actions). Necesita el secreto `PORTFOLIO_TOKEN` en este repositorio: un token fine-grained que solo accede a `matias98vega/portfolio`, con "Contents: Read and write". Sin el secreto se saltea sin error; si la demo no cambió, no hace commit.
Solo armarla: `npm run build:demo` (sale en `out-demo/`). Se revisa con `npm run typecheck` (`tsconfig.demo.json`).
