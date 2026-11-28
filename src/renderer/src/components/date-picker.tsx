import * as React from 'react'
import { CalendarIcon } from 'lucide-react'
import { dateToIso, isoToDate, weekdayIndex, WEEKDAYS } from '@shared/agenda'
import { formatDate } from '@shared/format'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Selector de fecha de shadcn/ui. value y onChange usan "AAAA-MM-DD". */
export function DatePicker({
  value,
  onChange,
  id,
  placeholder = 'Elegir fecha',
  className,
  disabled,
  'aria-invalid': invalid
}: {
  value: string
  onChange: (iso: string) => void
  id?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  'aria-invalid'?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const selected = value ? isoToDate(value) : undefined
  const [month, setMonth] = React.useState<Date | undefined>(selected)
  React.useEffect(() => {
    if (open) setMonth(selected ?? new Date())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={invalid}
          className={cn(
            'w-full justify-between font-normal aria-invalid:border-destructive dark:bg-input/30',
            !value && 'text-muted-foreground',
            className
          )}
        >
          <span className="truncate">{value ? `${WEEKDAYS[weekdayIndex(value)].slice(0, 3)} ${formatDate(value)}` : placeholder}</span>
          <CalendarIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          month={month}
          onMonthChange={setMonth}
          captionLayout="dropdown"
          startMonth={new Date(2020, 0)}
          endMonth={new Date(new Date().getFullYear() + 2, 11)}
          onSelect={(d) => {
            if (!d) return
            onChange(dateToIso(d))
            setOpen(false)
          }}
        />
        <div className="flex justify-between border-t p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(dateToIso(new Date()))
              setOpen(false)
            }}
          >
            Hoy
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
