import * as React from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftIcon, ArrowRightIcon, XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/**
 * Recorrido guiado: oscurece y desenfoca todo menos la parte que se explica (rodeada con un
 * anillo) y al lado pone un cuadro con qué es, "N de M" y Anterior / Siguiente / Saltar.
 * Teclado: ← →, Enter y Esc. El hueco viaja de una parte a la otra (se anima en JS, así el
 * recorte del fondo, el anillo y el cuadro se mueven juntos).
 *
 * Cada paso apunta a un elemento con `data-tour="..."`; los que no están en pantalla (un módulo
 * apagado) se saltean. Sin `target`, el cuadro va centrado (bienvenida y final).
 */
export interface TourStep {
  target?: string
  title: string
  body: React.ReactNode
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const PAD = 6 // aire alrededor de lo que se muestra
const RADIUS = 10
const GAP = 14 // entre el hueco y el cuadro
const CARD_W = 360
const MOVE_MS = 380

const TourContext = React.createContext<{ start: () => void }>({ start: () => {} })

/** Para arrancar el recorrido desde cualquier pantalla (ej. Ayuda). */
export function useTour(): { start: () => void } {
  return React.useContext(TourContext)
}

export function TourProvider({ start, children }: { start: () => void; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ start }), [start])
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}

function findTarget(step: TourStep | undefined): HTMLElement | null {
  if (!step?.target) return null
  return document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
}

function measure(el: HTMLElement | null): Rect | null {
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!r.width && !r.height) return null
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 }
}

/** El fondo con un hueco redondeado (evenodd: el rectángulo de la pantalla menos el del hueco). */
function holePath(r: Rect | null, vw: number, vh: number): string {
  const outer = `M0 0H${vw}V${vh}H0Z`
  if (!r || r.w <= 0) return `path(evenodd, '${outer}')`
  const k = Math.min(RADIUS, r.w / 2, r.h / 2)
  const { x, y, w, h } = r
  const inner =
    `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}A${k} ${k} 0 0 1 ${x + w - k} ${y + h}` +
    `H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z`
  return `path(evenodd, '${outer}${inner}')`
}

const ease = (t: number): number => 1 - Math.pow(1 - t, 3)
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** Sin hueco: un punto en el centro de la pantalla (así entra y sale "creciendo"). */
const centerRect = (): Rect => ({ x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0 })

/** Dónde va el cuadro: a la derecha si entra (el menú), si no abajo, arriba o a la izquierda. */
function cardPosition(r: Rect | null, cardH: number): { left: number; top: number } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const clampTop = (t: number) => Math.max(12, Math.min(t, vh - cardH - 12))
  const clampLeft = (l: number) => Math.max(12, Math.min(l, vw - CARD_W - 12))
  if (!r || r.w <= 0) return { left: (vw - CARD_W) / 2, top: (vh - cardH) / 2 }
  if (r.x + r.w + GAP + CARD_W <= vw - 12) return { left: r.x + r.w + GAP, top: clampTop(r.y + r.h / 2 - cardH / 2) }
  if (r.y + r.h + GAP + cardH <= vh - 12) return { left: clampLeft(r.x + r.w / 2 - CARD_W / 2), top: r.y + r.h + GAP }
  if (r.y - GAP - cardH >= 12) return { left: clampLeft(r.x + r.w / 2 - CARD_W / 2), top: r.y - GAP - cardH }
  return { left: clampLeft(r.x - GAP - CARD_W), top: clampTop(r.y + r.h / 2 - cardH / 2) }
}

export function Tour({ steps: allSteps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  // los pasos se fijan al abrir: los que apuntan a algo que no está (módulo apagado) no van
  const [steps, setSteps] = React.useState<TourStep[]>([])
  const [index, setIndex] = React.useState(0)
  const [closing, setClosing] = React.useState(false)
  const [mounted, setMounted] = React.useState(false)
  const [, force] = React.useReducer((n: number) => n + 1, 0)

  const shown = React.useRef<Rect>(centerRect()) // lo que se dibuja ahora (animado)
  const anim = React.useRef<{ from: Rect; t0: number } | null>(null)
  const goal = React.useRef<Rect | null>(null)
  const cardRef = React.useRef<HTMLDivElement>(null)
  const nextRef = React.useRef<HTMLButtonElement>(null)
  const [cardH, setCardH] = React.useState(180)

  React.useEffect(() => {
    if (!open) return
    setSteps(allSteps.filter((s) => !s.target || findTarget(s)))
    setIndex(0)
    setClosing(false)
    shown.current = centerRect()
    anim.current = null
    setMounted(true)
  }, [open, allSteps])

  const step = steps[index]

  // al cambiar de paso: que se vea el elemento y que el hueco viaje hasta él
  React.useLayoutEffect(() => {
    if (!mounted) return
    const el = findTarget(step)
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    anim.current = { from: { ...shown.current }, t0: performance.now() }
    nextRef.current?.focus({ preventScroll: true })
  }, [mounted, step])

  // cada cuadro: medir el destino (el menú puede estar colapsándose) y avanzar la animación
  React.useEffect(() => {
    if (!mounted) return
    let raf = 0
    const tick = () => {
      const target = closing ? centerRect() : (measure(findTarget(step)) ?? centerRect())
      goal.current = closing || !step?.target ? null : target
      const a = anim.current
      let next: Rect
      if (a) {
        const t = Math.min(1, (performance.now() - a.t0) / MOVE_MS)
        const e = ease(t)
        next = { x: lerp(a.from.x, target.x, e), y: lerp(a.from.y, target.y, e), w: lerp(a.from.w, target.w, e), h: lerp(a.from.h, target.h, e) }
        if (t >= 1) anim.current = null
      } else next = target
      const s = shown.current
      if (next.x !== s.x || next.y !== s.y || next.w !== s.w || next.h !== s.h) {
        shown.current = next
        force()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const onResize = () => force()
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [mounted, step, closing])

  React.useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight)
  }, [step, mounted])

  const finish = React.useCallback(() => {
    if (closing) return
    setClosing(true)
    anim.current = { from: { ...shown.current }, t0: performance.now() }
    window.setTimeout(() => {
      setMounted(false)
      setClosing(false)
      onClose()
    }, 260)
  }, [closing, onClose])

  const next = React.useCallback(() => (index >= steps.length - 1 ? finish() : setIndex(index + 1)), [index, steps.length, finish])
  const prev = React.useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  React.useEffect(() => {
    if (!mounted) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      const keys: Record<string, () => void> = { ArrowRight: next, Enter: next, ArrowLeft: prev, Escape: finish }
      const fn = keys[e.key]
      if (!fn) {
        // nada de atajos ni de escribir por detrás mientras dura el recorrido
        if (e.key !== 'Tab') e.preventDefault()
        return
      }
      e.preventDefault()
      e.stopPropagation()
      fn()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [mounted, next, prev, finish])

  if (!mounted || !step) return null

  const vw = window.innerWidth
  const vh = window.innerHeight
  const r = shown.current
  const hasHole = r.w > 1 && r.h > 1
  const pos = cardPosition(goal.current, cardH)
  const last = index === steps.length - 1

  return createPortal(
    <div className={cn('fixed inset-0 z-[100] [-webkit-app-region:no-drag]', 'transition-opacity duration-200', closing ? 'opacity-0' : 'animate-in fade-in-0 duration-300')}>
      {/* fondo oscuro y borroso, con el hueco recortado */}
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[3px] dark:bg-black/60" style={{ clipPath: holePath(hasHole ? r : null, vw, vh) }} />
      {/* tapa todo (también el hueco): durante el recorrido no se toca nada de atrás */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {hasHole && (
        <div
          className="pointer-events-none absolute rounded-[10px] ring-2 ring-primary/70 shadow-[0_0_0_6px_color-mix(in_oklab,var(--primary)_15%,transparent)]"
          style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="absolute flex flex-col gap-3 rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg transition-[left,top] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ left: pos.left, top: pos.top, width: CARD_W }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {index + 1} de {steps.length}
          </span>
          <Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-7 text-muted-foreground" aria-label="Salir del recorrido" onClick={finish}>
            <XIcon />
          </Button>
        </div>
        <div key={index} className="flex animate-enter flex-col gap-1.5">
          <h2 id="tour-title" className="text-base leading-tight font-semibold">
            {step.title}
          </h2>
          <div className="text-sm leading-relaxed text-muted-foreground">{step.body}</div>
        </div>
        {/* avance: una rayita por paso */}
        <div className="flex gap-1" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={cn('h-1 flex-1 rounded-full transition-colors duration-300', i <= index ? 'bg-primary' : 'bg-muted')} />
          ))}
        </div>
        <div className="flex items-center gap-2 pt-1">
          {!last && (
            <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={finish}>
              Saltar
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            {index > 0 && (
              <Button variant="outline" size="sm" onClick={prev}>
                <ArrowLeftIcon /> Anterior
              </Button>
            )}
            <Button ref={nextRef} size="sm" onClick={next}>
              {last ? 'Terminar' : index === 0 ? 'Empezar' : 'Siguiente'}
              {!last && <ArrowRightIcon />}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
