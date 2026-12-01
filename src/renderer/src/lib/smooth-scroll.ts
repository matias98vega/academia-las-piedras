import * as React from 'react'

/**
 * Scroll suave con la ruedita del mouse (Configuración → Apariencia, prendido por defecto).
 *
 * Cada "tick" de la ruedita no salta de golpe: el contenido se desliza hasta el destino en un
 * tiempo fijo, frenando al final (ease-out), como al deslizar el dedo en un celular. Ticks
 * seguidos se suman al destino y el deslizamiento sigue desde donde iba.
 *
 * Por qué duración fija y no un frenado exponencial: el exponencial nunca termina de frenar y
 * los últimos ~300 ms avanza de a menos de un píxel por cuadro, así que la pantalla se mueve
 * 1 px, se queda quieta, 1 px… y se notan saltitos. Con duración fija termina limpio.
 *
 * Solo toca la ruedita: el touchpad ya es suave por su cuenta, y el teclado, la barra de
 * scroll y Ctrl+ruedita (zoom) quedan como siempre.
 */

/** Cuánto dura el deslizamiento de un tick. */
const DURATION_MS = 320

/** Arranca rápido y frena suave hasta quedar quieta (cúbica). */
const easeOut = (t: number) => 1 - (1 - t) ** 3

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
    // tramo actual: sale de `from`, recorre `dist` en `dur` ms desde `start`, con ease-out
    let from = 0
    let dist = 0
    let dur = DURATION_MS
    let start = 0
    let to = 0 // destino final (suma de los ticks)
    let applied = 0 // lo que quedó en scrollTop (el navegador lo redondea a píxeles de pantalla)
    let frame = 0

    /** Posición y velocidad (px/ms) del tramo en un momento dado. */
    const at = (now: number): [number, number] => {
      const t = Math.min(1, Math.max(0, (now - start) / dur))
      return [from + dist * easeOut(t), t >= 1 ? 0 : (3 * dist * (1 - t) ** 2) / dur]
    }

    /**
     * scrollTop solo se mueve de a píxeles enteros. Al final del frenado (sobre todo en monitores
     * de 144/165 Hz) el avance por cuadro es de menos de un píxel y la pantalla quedaba
     * "1 px, quieta, quieta, 1 px…". Por eso, mientras desliza, el resto fraccionario se dibuja
     * corriendo el contenido unos décimos de píxel por GPU (`translate`, que no choca con las
     * animaciones de entrada que usan `transform`); al terminar se saca.
     */
    let shifted: HTMLElement | null = null
    const contentOf = (scroller: HTMLElement) =>
      scroller !== document.scrollingElement && scroller !== document.body && scroller.childElementCount === 1 ? (scroller.firstElementChild as HTMLElement) : null
    const shift = (content: HTMLElement | null, px: number) => {
      if (!content) return
      if (shifted !== content) {
        clearShift()
        shifted = content
        content.style.willChange = 'translate'
      }
      content.style.translate = px ? `0 ${-px}px` : ''
    }
    const clearShift = () => {
      if (!shifted) return
      shifted.style.translate = ''
      shifted.style.willChange = ''
      shifted = null
    }

    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      clearShift()
      el = null
    }

    const tick = (now: number) => {
      if (!el || !el.isConnected) return stop()
      // si algo más movió el scroll (barra, teclado, "Volver"), se suelta
      if (Math.abs(el.scrollTop - applied) > 2) return stop()
      const pos = at(now)[0]
      const content = contentOf(el)
      el.scrollTop = content ? Math.floor(pos) : pos
      applied = el.scrollTop
      if (now - start >= dur) return stop()
      shift(content, pos - applied)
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
      const now = performance.now()
      if (scroller !== el || !frame) {
        cancelAnimationFrame(frame)
        el = scroller
        from = to = applied = scroller.scrollTop
        dist = 0
        start = now
        frame = requestAnimationFrame(tick)
      }
      const [pos, speed] = at(now)
      const max = scroller.scrollHeight - scroller.clientHeight
      to = Math.round(Math.max(0, Math.min(max, to + e.deltaY * unit)))
      const d = to - pos
      if (!d) return
      // Tramo nuevo desde donde va ahora. Sale con la velocidad que traía (así no hay un frenazo
      // a mitad de camino) o con la de un tick normal si es mayor; la duración se ajusta para que
      // la curva siga siendo un ease-out que termina quieto justo en el destino.
      const base = (3 * d) / DURATION_MS
      const v0 = Math.sign(speed) === Math.sign(d) && Math.abs(speed) > Math.abs(base) ? speed : base
      from = pos
      dist = d
      dur = (3 * d) / v0
      start = now
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
      stop()
    }
  }, [enabled])
}
