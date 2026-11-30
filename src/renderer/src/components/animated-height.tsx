import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * Contenedor que anima su altura cuando cambia el contenido de adentro
 * (por ejemplo al pasar de una vista larga a una corta), en lugar de saltar de golpe.
 */
export function AnimatedHeight({ children, className, duration = 320 }: { children: React.ReactNode; className?: string; duration?: number }) {
  const inner = React.useRef<HTMLDivElement>(null)
  const [height, setHeight] = React.useState<number | undefined>(undefined)

  React.useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div
      className={cn('overflow-hidden motion-reduce:transition-none!', className)}
      style={{ height, transition: height === undefined ? undefined : `height ${duration}ms cubic-bezier(0.32, 0.72, 0, 1)` }}
    >
      <div ref={inner}>{children}</div>
    </div>
  )
}
