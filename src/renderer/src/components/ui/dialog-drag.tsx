import * as React from 'react'
import { TITLEBAR_HEIGHT } from '@shared/api'
import { cn } from '@/lib/utils'

/**
 * Diálogos que se pueden mover: se arrastran desde el título (el encabezado) o desde la franja
 * de arriba del cuadro. Doble clic ahí lo vuelve al centro. Cada vez que se abre arranca centrado,
 * porque el contenido del diálogo se desmonta al cerrarse.
 *
 * El corrimiento se aplica con margin (no con transform) para no pisar el centrado con translate
 * ni las animaciones de entrada y salida.
 */

/** Cuánto del cuadro tiene que quedar siempre a la vista para poder agarrarlo de nuevo. */
const KEEP_VISIBLE = 80
const KEEP_VISIBLE_TOP = 56

/** Lo que se toca en el encabezado y no debe empezar un arrastre. */
const INTERACTIVE = 'button, a, input, textarea, select, label, [role="combobox"], [role="button"], [role="switch"], [role="checkbox"], [contenteditable="true"]'

type HandleProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
  onDoubleClick: (e: React.MouseEvent<HTMLElement>) => void
}

const DragHandleContext = React.createContext<HandleProps | null>(null)

/** Lo usa el contenido del diálogo: devuelve la ref del cuadro, las props de la manija y si ya se movió. */
export function useDialogDrag(enabled: boolean) {
  const contentRef = React.useRef<HTMLDivElement>(null)
  const offset = React.useRef({ x: 0, y: 0 })
  const [moved, setMoved] = React.useState(false)
  // mientras se arrastra, el fondo queda transparente (sin oscuro ni desenfoque) para ver lo de atrás
  const [dragging, setDragging] = React.useState(false)

  const apply = React.useCallback((x: number, y: number, animate = false) => {
    offset.current = { x, y }
    const el = contentRef.current
    if (!el) return
    // el cuadro tiene `duration-200` sin propiedad, o sea transición de todo: al arrastrar
    // eso lo hacía ir atrás del mouse. Mientras se arrastra, sin transición.
    el.style.transition = animate ? 'margin 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none'
    el.style.marginLeft = x ? `${x}px` : ''
    el.style.marginTop = y ? `${y}px` : ''
  }, [])

  const onPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled || e.button !== 0 || (e.target as Element).closest(INTERACTIVE)) return
      const el = contentRef.current
      if (!el) return
      e.preventDefault()
      const handle = e.currentTarget
      handle.setPointerCapture(e.pointerId)
      const start = { px: e.clientX, py: e.clientY, ...offset.current }
      const rect = el.getBoundingClientRect()
      document.body.style.cursor = 'grabbing'
      setDragging(true)

      const move = (ev: PointerEvent) => {
        let dx = ev.clientX - start.px
        let dy = ev.clientY - start.py
        dx = Math.min(Math.max(dx, KEEP_VISIBLE - rect.right), window.innerWidth - KEEP_VISIBLE - rect.left)
        // arriba no pasa de la barra de título: ahí están los botones de minimizar, maximizar y cerrar
        dy = Math.min(Math.max(dy, TITLEBAR_HEIGHT - rect.top), window.innerHeight - KEEP_VISIBLE_TOP - rect.top)
        apply(start.x + dx, start.y + dy)
      }
      const up = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', up)
        handle.removeEventListener('pointercancel', up)
        document.body.style.cursor = ''
        setDragging(false)
        setMoved(offset.current.x !== 0 || offset.current.y !== 0)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', up)
      handle.addEventListener('pointercancel', up)
    },
    [enabled, apply]
  )

  const onDoubleClick = React.useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!enabled || (e.target as Element).closest(INTERACTIVE)) return
      apply(0, 0, true)
      setMoved(false)
    },
    [enabled, apply]
  )

  const handleProps = React.useMemo<HandleProps | null>(() => (enabled ? { onPointerDown, onDoubleClick } : null), [enabled, onPointerDown, onDoubleClick])
  return { contentRef, handleProps, moved, dragging }
}

/** Da las props de la manija a los encabezados que estén dentro del diálogo. */
export function DragHandleProvider({ value, children }: { value: HandleProps | null; children: React.ReactNode }) {
  return <DragHandleContext.Provider value={value}>{children}</DragHandleContext.Provider>
}

/** Props para que un encabezado sirva de manija (vacío si el diálogo no se mueve). */
export function useDragHandleProps(): HandleProps | null {
  return React.useContext(DragHandleContext)
}

export const DRAG_HANDLE_CLASS = 'cursor-grab select-none active:cursor-grabbing'

/** Franja invisible arriba del cuadro, para agarrarlo aunque el encabezado tenga poco lugar libre. */
export function DragStrip() {
  const handle = React.useContext(DragHandleContext)
  if (!handle) return null
  return <div aria-hidden className="absolute inset-x-0 top-0 h-6 cursor-grab active:cursor-grabbing" {...handle} />
}

/**
 * Clase del fondo: oscuro y desenfocado. Mientras se arrastra el cuadro desaparece (para ver dónde
 * dejarlo) y, una vez corrido, queda más claro y sin desenfoque, para poder leer lo de atrás.
 */
export function overlayClass(moved: boolean, dragging = false) {
  return cn(
    'fixed inset-0 z-50 transition-[background-color,backdrop-filter] duration-200',
    dragging ? 'bg-transparent backdrop-blur-none' : moved ? 'bg-black/25 backdrop-blur-none' : 'bg-black/50 backdrop-blur-[3px]'
  )
}
