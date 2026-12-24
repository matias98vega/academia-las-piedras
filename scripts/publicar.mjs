// Publica una versión nueva: sube el número en package.json, hace commit "Versión X.Y.Z" y push a main.
// GitHub Actions ("Publicar versión") arma el instalador y la app instalada se actualiza sola.
//
// Uso: node scripts/publicar.mjs patch|minor|beta
//   (npm run publicar:parche / npm run publicar:menor / npm run publicar:prueba)
//
// "beta" publica una versión de prueba (0.25.1-beta.0): la reciben solo las academias con el canal
// de prueba (panel → updates.channel "beta"). Cuando anda bien, publicar:parche la saca para todas.
//
// Antes se hacía todo en una línea de package.json, pero en Windows el mensaje del commit quedaba
// mal: la variable con la versión no se reemplaza en cmd y, además, tenía el número viejo.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const kind = process.argv[2]
if (kind !== 'patch' && kind !== 'minor' && kind !== 'beta') {
  console.error('Uso: node scripts/publicar.mjs patch|minor|beta')
  process.exit(1)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`)
  process.exit(1)
}

// solo desde main y sin cambios sin guardar: lo que se publica es exactamente lo que está en main
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('Hay que estar en la rama main para publicar.')
if (git('status', '--porcelain')) fail('Hay cambios sin commit. Guardalos (o descartalos) antes de publicar.')
git('fetch', 'origin', 'main')
if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') fail('main en GitHub tiene cambios que no están acá. Hacé git pull primero.')

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
execFileSync(npm, ['version', ...(kind === 'beta' ? ['prerelease', '--preid', 'beta'] : [kind]), '--no-git-tag-version'], { stdio: 'inherit', shell: process.platform === 'win32' })
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

git('add', 'package.json', 'package-lock.json')
git('commit', '-m', `Versión ${version}`)
execFileSync('git', ['push', 'origin', 'main'], { stdio: 'inherit' })
console.log(`\n✓ Versión ${version} enviada. GitHub arma el instalador en unos minutos.\n`)
