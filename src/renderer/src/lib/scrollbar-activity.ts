/**
 * Marca con `data-scrolling` al elemento que se está desplazando, y lo desmarca un rato
 * después de que para. El CSS (index.css) usa esa marca para mostrar la barra de scroll,
 * que en reposo queda escondida.
 */
const HIDE_AFTER_MS = 900

export function installScrollbarActivity(): void {
  const timers = new WeakMap<Element, number>()
  document.addEventListener(
    'scroll',
    (e) => {
      const el = e.target instanceof Element ? e.target : document.scrollingElement
      if (!el) return
      if (!el.hasAttribute('data-scrolling')) el.setAttribute('data-scrolling', '')
      clearTimeout(timers.get(el))
      timers.set(el, window.setTimeout(() => el.removeAttribute('data-scrolling'), HIDE_AFTER_MS))
    },
    { capture: true, passive: true }
  )
}
