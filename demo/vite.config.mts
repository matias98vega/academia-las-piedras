// Demo web (`npm run build:demo` → out-demo/): la interfaz de siempre con la base en el navegador.
// Se copia a la web del portfolio (public/demo/academia/). Ver demo/README.md.
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const root = resolve(import.meta.dirname, '..')

// el Repo (PIN) y la base (guardar) usan el Buffer de Node; en el navegador se le da uno chiquito solo a esos archivos
// (un Buffer global confunde a librerías que preguntan si existe, como recharts)
const demoBuffer = (): Plugin => ({
  name: 'demo-buffer',
  transform(code, id) {
    if (/\/src\/main\/(repo|db)\.ts$/.test(id)) return `import { DemoBuffer as Buffer } from ${JSON.stringify(resolve(import.meta.dirname, 'shims/buffer.ts'))}\n${code}`
  }
})
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  publicDir: resolve(import.meta.dirname, 'public'),
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    alias: [
      { find: '@shared', replacement: resolve(root, 'src/shared') },
      { find: '@main', replacement: resolve(root, 'src/main') },
      { find: '@', replacement: resolve(root, 'src/renderer/src') },
      { find: /^node:fs$/, replacement: resolve(import.meta.dirname, 'shims/fs.ts') },
      { find: /^node:path$/, replacement: resolve(import.meta.dirname, 'shims/path.ts') },
      { find: /^node:crypto$/, replacement: resolve(import.meta.dirname, 'shims/crypto.ts') },
      { find: /^sql\.js$/, replacement: resolve(root, 'node_modules/sql.js/dist/sql-wasm-browser.js') }
    ]
  },
  plugins: [react(), tailwindcss()],
  // los datos (Repo + sql.js) corren en un Web Worker: demo/worker.ts
  worker: { format: 'es', plugins: () => [demoBuffer()] },
  build: { outDir: resolve(root, 'out-demo'), emptyOutDir: true, chunkSizeWarningLimit: 6000 }
})
