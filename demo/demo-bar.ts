// Lo propio de la demo: un cartel arriba a la derecha (donde en Windows van los botones de la ventana)
// con "Reiniciar" y "Volver", y un aviso en pantallas chicas.
import { resetDemo } from './runtime'

const BACK = new URLSearchParams(location.search).get('volver') ?? (document.referrer && new URL(document.referrer).origin === location.origin ? document.referrer : '/')

function bar(): void {
  const el = document.createElement('div')
  el.id = 'demo-bar'
  el.innerHTML = `
    <span class="demo-tag">Demo</span>
    <button type="button" data-act="reset" title="Vuelve a los datos de prueba del principio">Reiniciar</button>
    <a href="${BACK.replace(/"/g, '&quot;')}" title="Volver al sitio">Salir</a>`
  const style = document.createElement('style')
  style.textContent = `
    #demo-bar{position:fixed;top:6px;right:10px;z-index:60;display:flex;align-items:center;gap:4px;font:500 12px/1 'Inter Variable',system-ui,sans-serif;
      padding:3px;border-radius:999px;background:color-mix(in oklab,var(--sidebar,#171717) 80%,transparent);border:1px solid var(--border,#2a2a2a);color:var(--muted-foreground,#a3a3a3);backdrop-filter:blur(6px)}
    #demo-bar .demo-tag{padding:4px 8px;border-radius:999px;background:var(--brand-orange,#dc712d);color:#fff;font-weight:600;letter-spacing:.02em}
    #demo-bar button,#demo-bar a{all:unset;cursor:pointer;padding:4px 8px;border-radius:999px;color:var(--foreground,#fafafa)}
    #demo-bar button:hover,#demo-bar a:hover{background:var(--accent,#262626)}
    #demo-small{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(10,10,10,.92);color:#fafafa;font:15px/1.5 'Inter Variable',system-ui,sans-serif;text-align:center}
    #demo-small div{max-width:340px}
    #demo-small b{display:block;font-size:18px;margin-bottom:8px}
    #demo-small button{all:unset;cursor:pointer;margin-top:18px;padding:10px 18px;border-radius:8px;background:#fafafa;color:#0a0a0a;font-weight:600}`
  document.head.appendChild(style)
  document.body.appendChild(el)
  el.querySelector('[data-act="reset"]')!.addEventListener('click', async () => {
    await resetDemo()
    location.reload()
  })
}

function smallScreen(): void {
  if (window.innerWidth >= 900 || sessionStorage.getItem('demo-small-ok')) return
  const el = document.createElement('div')
  el.id = 'demo-small'
  el.innerHTML = `<div><b>Mejor en una computadora</b>La app está hecha para usarse en una notebook o PC con Windows. En una pantalla chica se ve apretada, pero podés probarla igual.<br><button type="button">Ver igual</button></div>`
  el.querySelector('button')!.addEventListener('click', () => {
    sessionStorage.setItem('demo-small-ok', '1')
    el.remove()
  })
  document.body.appendChild(el)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => (bar(), smallScreen()))
else (bar(), smallScreen())
