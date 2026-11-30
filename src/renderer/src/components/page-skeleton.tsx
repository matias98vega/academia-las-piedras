import * as React from 'react'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Lo que se ve mientras carga una pantalla (ficha, cargar clase, enviar).
 * Aparece recién a los 150 ms: la base es local y casi siempre carga antes, así no parpadea.
 */
export function PageSkeleton({ cards = 2 }: { cards?: number }) {
  const [show, setShow] = React.useState(false)
  React.useEffect(() => {
    const t = setTimeout(() => setShow(true), 150)
    return () => clearTimeout(t)
  }, [])
  if (!show) return null
  return (
    <div className="mx-auto flex max-w-6xl animate-fade flex-col gap-6 px-8 py-8" aria-busy="true" aria-label="Cargando">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="flex flex-col gap-4 rounded-xl border p-6">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  )
}
