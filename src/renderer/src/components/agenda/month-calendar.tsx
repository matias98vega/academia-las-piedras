import * as React from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { addDays, dateToIso, isoToDate, MONTHS, weekdayIndex, WEEKDAYS_SHORT } from '@shared/agenda'
import type { WorkDay } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** Primer día visible del mes (lunes de la primera semana). */
export function monthGridStart(month: string): string {
  return addDays(month, -weekdayIndex(month))
}

export function MonthCalendar({
  month,
  selected,
  today,
  counts,
  hours,
  onSelect,
  onMonthChange,
  wrapDay
}: {
  month: string // YYYY-MM-01
  selected: string
  today: string
  counts: Record<string, number>
  hours: WorkDay[]
  onSelect: (iso: string) => void
  onMonthChange: (month: string) => void
  /** Para envolver cada día (por ejemplo, con un menú de clic derecho). */
  wrapDay?: (iso: string, node: React.ReactElement) => React.ReactNode
}) {
  const m = isoToDate(month)
  const start = monthGridStart(month)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const shift = (n: number) => onMonthChange(dateToIso(new Date(m.getFullYear(), m.getMonth() + n, 1, 12)))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Hint label="Mes anterior">
          <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(-1)} aria-label="Mes anterior">
            <ChevronLeftIcon />
          </Button>
        </Hint>
        <span className="text-sm font-medium capitalize">
          {MONTHS[m.getMonth()]} {m.getFullYear()}
        </span>
        <Hint label="Mes siguiente">
          <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(1)} aria-label="Mes siguiente">
            <ChevronRightIcon />
          </Button>
        </Hint>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS_SHORT.map((d) => (
          <span key={d} className="pb-1 text-xs text-muted-foreground">
            {d}
          </span>
        ))}
        {days.map((iso) => {
          const inMonth = iso.slice(0, 7) === month.slice(0, 7)
          const isSel = iso === selected
          const isToday = iso === today
          const closed = !hours[weekdayIndex(iso)]?.open
          const n = counts[iso] ?? 0
          const node = (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              className={cn(
                'relative flex aspect-square flex-col items-center justify-center rounded-md text-sm transition-colors',
                // Los días de otro mes van en gris pero legibles: pueden tener clases (ej. mañana es 1.º).
                (inMonth && !closed) || n > 0 ? 'text-foreground' : 'text-muted-foreground',
                !isSel && 'hover:bg-accent',
                isToday && !isSel && 'ring-1 ring-primary/40',
                isSel && 'bg-primary font-medium text-primary-foreground'
              )}
              aria-label={`${iso}${n ? `, ${n} turnos` : ''}`}
              aria-pressed={isSel}
            >
              {isoToDate(iso).getDate()}
              {n > 0 && (
                <span aria-hidden className={cn('absolute bottom-1.5 flex gap-0.5', isSel ? 'text-primary-foreground/80' : 'text-brand-orange')}>
                  {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                    <span key={i} className="size-1 rounded-full bg-current" />
                  ))}
                </span>
              )}
            </button>
          )
          return wrapDay ? <React.Fragment key={iso}>{wrapDay(iso, node)}</React.Fragment> : node
        })}
      </div>
    </div>
  )
}
