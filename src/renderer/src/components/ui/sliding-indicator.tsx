import * as React from 'react'
import { cn } from '@/lib/utils'
import { useSettingsOrDefault } from '@/hooks/app-context'

// Pastilla que se desliza hasta la opción elegida (selectores, pestañas y el menú), en vez de
// que el fondo cambie de golpe. Es "elástica": el borde que va adelante llega primero y el de
// atrás lo alcanza después, así se estira un poco mientras viaja.

export interface IndicatorBox {
  /** Posición y tamaño de la opción elegida, relativos al contenedor. */
  x: number
  y: number
  w: number
  h: number
  /** Tamaño del contenedor (para posicionar con left/right o top/bottom). */
  cw: number
  ch: number
  /** El elemento elegido, para que quien lo usa decida el estilo. */
  el: HTMLElement
}

/** Suma los offsets hasta el contenedor (no usa getBoundingClientRect: los diálogos entran con escala). */
function offsetWithin(el: HTMLElement, root: HTMLElement): { x: number; y: number } | null {
  let x = 0
  let y = 0
  let n: HTMLElement | null = el
  while (n && n !== root) {
    x += n.offsetLeft
    y += n.offsetTop
    n = n.offsetParent as HTMLElement | null
  }
  return n === root ? { x, y } : null
}

/**
 * Mide la opción elegida (`active`) dentro del contenedor del ref y la vuelve a medir cuando
 * cambia la elegida o cambia el tamaño de algo (`items`: las opciones, para el ResizeObserver).
 * El contenedor tiene que tener `position: relative`.
 */
export function useSlidingIndicator<T extends HTMLElement>(active: string, items: string, enabled = true) {
  const ref = React.useRef<T>(null)
  const [box, setBox] = React.useState<IndicatorBox | null>(null)
  // se apaga en Configuración → Apariencia; sin pastilla, la elegida pinta su propio fondo
  if (!useSettingsOrDefault().slidingSelection) enabled = false

  React.useLayoutEffect(() => {
    const root = ref.current
    if (!root || !enabled) {
      setBox(null)
      return
    }
    const measure = () => {
      const el = root.querySelector<HTMLElement>(active)
      const pos = el && el.offsetWidth ? offsetWithin(el, root) : null
      if (!el || !pos) {
        setBox((b) => (b ? null : b))
        return
      }
      const next: IndicatorBox = { ...pos, w: el.offsetWidth, h: el.offsetHeight, cw: root.clientWidth, ch: root.clientHeight, el }
      setBox((b) => (b && b.el === el && b.x === next.x && b.y === next.y && b.w === next.w && b.h === next.h && b.cw === next.cw && b.ch === next.ch ? b : next))
    }
    const ro = new ResizeObserver(measure)
    const observeAll = () => {
      ro.disconnect()
      ro.observe(root)
      root.querySelectorAll<HTMLElement>(items).forEach((n) => ro.observe(n))
    }
    const mo = new MutationObserver((records) => {
      if (records.some((r) => r.type === 'childList')) observeAll()
      measure()
    })
    mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'data-nav-active', 'data-active'] })
    observeAll()
    measure()
    return () => {
      mo.disconnect()
      ro.disconnect()
    }
  }, [active, items, enabled])

  return { ref, box }
}

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** La pastilla. Va como primer hijo del contenedor, así las opciones se dibujan encima. */
export function SlidingIndicator({
  box,
  axis = 'x',
  underline,
  className
}: {
  box: IndicatorBox | null
  axis?: 'x' | 'y'
  /** Una rayita abajo de la opción (como las pestañas subrayadas) en vez de una pastilla. */
  underline?: boolean
  className?: string
}) {
  // la primera vez aparece en su lugar, sin viajar desde la nada
  const [ready, setReady] = React.useState(false)
  const last = React.useRef<IndicatorBox | null>(null)
  React.useEffect(() => {
    if (!box || ready) return
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setReady(true))))
    return () => cancelAnimationFrame(id)
  }, [box, ready])
  React.useEffect(() => {
    if (box) last.current = box
  }, [box])
  if (!box) return null

  const prev = last.current
  const forward = !prev || (axis === 'x' ? box.x >= prev.x : box.y >= prev.y)
  const fast = `220ms ${EASE}`
  const slow = `380ms ${EASE} 30ms`
  const [start, end] = axis === 'x' ? ['left', 'right'] : ['top', 'bottom']
  const transition = ready ? `${start} ${forward ? slow : fast}, ${end} ${forward ? fast : slow}` : 'none'
  const style: React.CSSProperties =
    axis === 'x'
      ? { left: box.x, right: box.cw - box.x - box.w, top: underline ? box.y + box.h - 2 : box.y, height: underline ? 2 : box.h, transition }
      : { top: box.y, bottom: box.ch - box.y - box.h, left: box.x, width: box.w, transition }
  return <span aria-hidden data-slot="sliding-indicator" className={cn('pointer-events-none absolute', className)} style={style} />
}
