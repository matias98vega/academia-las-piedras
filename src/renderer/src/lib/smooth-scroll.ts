import * as React from 'react'

/**
 * Scroll suave con la ruedita del mouse (Configuración → Apariencia, apagado por defecto).
 *
 * Cada "tick" de la ruedita no salta de golpe: suma distancia a un destino y el contenido
 * se desliza hacia ahí frenando de a poco (decaimiento exponencial), como al deslizar el dedo
 * en un celular. Ticks seguidos se acumulan y el movimiento sigue fluido.
 *
 * Solo toca la ruedita: el touchpad ya es suave por su cuenta, y el teclado, la barra de
 * scroll y Ctrl+ruedita (zoom) quedan como siempre.
 */

/** Cuánto tarda en frenar: más alto = más largo y "resbaloso". */
const TAU_MS = 110

function canScroll(el: Element, dy: number): boolean {
  const { overflowY } = getComputedStyle(el)
  if (overflowY !== 'auto' && overflowY !== 'scroll' && overflowY !== 'overlay') return false
  if (el.scrollHeight - el.clientHeight < 1) return false
  return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0
}

/** El contenedor que se mueve con la ruedita: el más cercano que todavía puede ir en esa dirección. */
function scrollerFor(start: EventTarget | null, dy: number): HTMLElement | null {
  let el = start instanceof Element ? start : null
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && canScroll(el, dy)) return el
    el = el.parentElement
  }
  const root = document.scrollingElement
  return root instanceof HTMLElement && root.scrollHeight - root.clientHeight > 1 ? root : null
}

/** Una ruedita de mouse manda saltos de 120 en wheelDelta; el touchpad, valores chicos y sueltos. */
function isMouseWheel(e: WheelEvent): boolean {
  if (e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return true
  const raw = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
  if (typeof raw === 'number' && raw !== 0) return Math.abs(raw) % 120 === 0
  return Math.abs(e.deltaY) >= 50
}

export function useSmoothWheel(enabled: boolean): void {
  React.useEffect(() => {
    if (!enabled) return
    let el: HTMLElement | null = null
    let target = 0
    let pos = 0 // posición con decimales (scrollTop redondea)
    let frame = 0
    let last = 0
    let applied = 0 // lo que quedó en scrollTop después de moverlo (el navegador redondea)

    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      el = null
    }

    const tick = (now: number) => {
      if (!el || !el.isConnected) return stop()
      // si algo más movió el scroll (barra, teclado, "Volver"), se suelta
      if (Math.abs(el.scrollTop - applied) > 2) return stop()
      const dt = Math.max(0, Math.min(now - last, 50))
      last = now
      pos += (target - pos) * (1 - Math.exp(-dt / TAU_MS))
      if (Math.abs(target - pos) < 0.5) pos = target
      el.scrollTop = pos
      applied = el.scrollTop
      if (pos === target) return stop()
      frame = requestAnimationFrame(tick)
    }

    const onWheel = (e: WheelEvent) => {
      // lo que otro ya atajó (un diálogo que bloquea el fondo), el zoom y el scroll de costado quedan igual
      if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return
      if (!isMouseWheel(e)) return
      const scroller = scrollerFor(e.target, e.deltaY)
      if (!scroller) return
      e.preventDefault()
      const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scroller.clientHeight : 1
      if (scroller !== el || !frame) {
        cancelAnimationFrame(frame)
        el = scroller
        pos = target = applied = scroller.scrollTop
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
      const max = scroller.scrollHeight - scroller.clientHeight
      target = Math.max(0, Math.min(max, target + e.deltaY * unit))
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
      stop()
    }
  }, [enabled])
}
