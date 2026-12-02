import type { Appointment } from '@shared/types'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Hint } from '@/components/ui/tooltip'

/** La instancia de una prueba como en la pizarra ("Pv", "RP/Prac"), con lo que significa al pasar el mouse. */
export function ExamInstanceBadge({ a, className }: { a: Pick<Appointment, 'examInstanceName' | 'examInstanceDescription'>; className?: string }) {
  if (!a.examInstanceName) return null
  const badge = (
    <Badge variant="outline" className={cn('font-semibold', className)}>
      {a.examInstanceName}
    </Badge>
  )
  return a.examInstanceDescription ? <Hint label={a.examInstanceDescription}>{badge}</Hint> : badge
}
