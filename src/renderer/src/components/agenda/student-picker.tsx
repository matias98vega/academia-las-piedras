import * as React from 'react'
import { SearchIcon, XIcon } from 'lucide-react'
import type { StudentSummary } from '@shared/types'
import { formatCi } from '@shared/format'
import { api } from '@/lib/api'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** Buscador de alumnos por cédula o nombre, para elegir uno. */
export function StudentPicker({
  value,
  onChange,
  autoFocus
}: {
  value: StudentSummary | null
  onChange: (s: StudentSummary | null) => void
  autoFocus?: boolean
}) {
  const [query, setQuery] = React.useState('')
  const [results, setResults] = React.useState<StudentSummary[]>([])
  const [open, setOpen] = React.useState(false)
  const [active, setActive] = React.useState(0)

  React.useEffect(() => {
    if (value) return
    let alive = true
    const t = setTimeout(() => {
      void api.studentsList({ search: query, status: 'active' }).then((r) => {
        if (!alive) return
        setResults(r.slice(0, 6))
        setActive(0)
      })
    }, 120)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [query, value])

  if (value) {
    return (
      <div className="flex h-9 items-center justify-between rounded-md border bg-muted/40 px-3 text-sm">
        <span>
          <span className="font-medium">
            {value.firstName} {value.lastName}
          </span>
          <span className="text-muted-foreground"> · CI {formatCi(value.ci)}</span>
        </span>
        <Hint label="Elegir otro alumno">
          <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="Cambiar alumno" onClick={() => onChange(null)}>
            <XIcon className="size-3.5" />
          </Button>
        </Hint>
      </div>
    )
  }

  return (
    <div className="relative">
      <SearchIcon className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
      <Input
        autoFocus={autoFocus}
        className="pl-9"
        placeholder="Buscar por cédula o nombre…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, results.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault()
            onChange(results[active])
          }
        }}
        role="combobox"
        aria-expanded={open}
      />
      {open && query.trim() !== '' && results.length > 0 && (
        <div className="absolute top-full right-0 left-0 z-50 mt-1 animate-fade overflow-hidden rounded-md border bg-popover p-1 shadow-md" role="listbox">
          {results.map((s, i) => (
            <button
              key={s.ci}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => onChange(s)}
              className={cn('flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm', i === active && 'bg-accent')}
            >
              <span>
                {s.firstName} {s.lastName}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatCi(s.ci)} · {s.courses.map((c) => c.categoryName).join(', ') || s.categoryName || ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
