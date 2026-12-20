// Arma la demo web y la copia a la web del portfolio (public/demo/academia).
// Uso: npm run demo:portfolio            (busca el portfolio en ../portfolio)
//      PORTFOLIO_DIR=C:\ruta\portfolio npm run demo:portfolio
import { execSync } from 'node:child_process'
import { cpSync, existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const portfolio = resolve(root, process.env.PORTFOLIO_DIR ?? '../portfolio')
if (!existsSync(resolve(portfolio, 'package.json'))) {
  console.error(`No encontré el portfolio en ${portfolio}. Indicá la carpeta con PORTFOLIO_DIR.`)
  process.exit(1)
}
execSync('npm run build:demo', { cwd: root, stdio: 'inherit' })
const target = resolve(portfolio, 'public/demo/academia')
rmSync(target, { recursive: true, force: true })
cpSync(resolve(root, 'out-demo'), target, { recursive: true })
console.log(`\n✓ Demo copiada a ${target}. Falta el commit y el push en el portfolio.`)
