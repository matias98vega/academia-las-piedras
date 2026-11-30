import * as React from 'react'
import { ChevronsUpDownIcon, CheckIcon } from 'lucide-react'
import type { StudentSummary } from '@shared/types'
import { formatCi } from '@shared/format'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'

/**
 * Elegir un alumno (Combobox de shadcn: Popover + Command). Busca por cédula o nombre, sin
 * importar tildes (la búsqueda la hace la base), y se maneja con flechas y Enter.
 * Con autoFocus y sin alumno elegido, se abre solo para poder escribir enseguida.
 */
export function StudentPicker({
  value,
  onChange,
  autoFocus
}: {
  value: StudentSummary | null
  onChange: (s: StudentSummary | null) => void
  autoFocus?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [results, setResults] = React.useState<StudentSummary[]>([])

  React.useEffect(() => {
    if (autoFocus && !value) {
      const t = setTimeout(() => setOpen(true), 150) // después de que termine de abrirse el diálogo
      return () => clearTimeout(t)
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(() => {
      void api.studentsList({ search: query, status: 'active' }).then((r) => alive && setResults(r.slice(0, 8)))
    }, 120)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [query, open])

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between px-3 font-normal active:scale-100">
          {value ? (
            <span className="truncate">
              <span className="font-medium">
                {value.firstName} {value.lastName}
              </span>
              <span className="text-muted-foreground"> · CI {formatCi(value.ci)}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Buscar por cédula o nombre…</span>
          )}
          <ChevronsUpDownIcon className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        {/* el filtro lo hace la base (sin tildes), por eso shouldFilter={false} */}
        <Command shouldFilter={false}>
          <CommandInput placeholder="Cédula o nombre…" value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>{query.trim() ? 'No hay alumnos activos con ese nombre o cédula.' : 'Escribí para buscar.'}</CommandEmpty>
            <CommandGroup>
              {results.map((s) => (
                <CommandItem
                  key={s.ci}
                  value={s.ci}
                  onSelect={() => {
                    onChange(s)
                    setOpen(false)
                    setQuery('')
                  }}
                >
                  <CheckIcon className={cn('size-4', value?.ci === s.ci ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">
                    {s.firstName} {s.lastName}
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {formatCi(s.ci)}
                    {(s.courses.map((c) => c.categoryName).join(', ') || s.categoryName) && ` · ${s.courses.map((c) => c.categoryName).join(', ') || s.categoryName}`}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
