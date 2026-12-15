import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { UserIcon } from 'lucide-react'
import type { StudentSummary } from '@shared/types'
import { formatCi } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from '@/components/ui/command'

export interface PaletteScreen {
  to: string
  label: string
  icon: React.ElementType
  shortcut?: string
}

/** Sin tildes ni mayúsculas, para comparar ("Envíos" = "envios"). */
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/**
 * Buscador general (Ctrl+K): ir a cualquier alumno (por nombre o cédula) o a cualquier pantalla.
 * Los alumnos los busca la base (sin tildes); las pantallas se filtran acá.
 */
export function CommandPalette({ open, onOpenChange, screens }: { open: boolean; onOpenChange: (o: boolean) => void; screens: PaletteScreen[] }) {
  const { settings } = useApp()
  const navigate = useNavigate()
  const [query, setQuery] = React.useState('')
  const [students, setStudents] = React.useState<StudentSummary[]>([])

  React.useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(() => {
      void api.studentsList({ search: query, status: 'all' }).then((r) => alive && setStudents(r.slice(0, 8)))
    }, 100)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [query, open])

  const go = (to: string) => {
    onOpenChange(false)
    setQuery('')
    navigate(to)
  }
  const shownScreens = screens.filter((s) => norm(s.label).includes(norm(query.trim())))

  return (
    <CommandDialog
      shouldFilter={false}
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) setQuery('')
      }}
    >
      <CommandInput placeholder="Buscá un alumno (nombre o cédula) o una pantalla…" value={query} onValueChange={setQuery} />
      <CommandList className="max-h-[360px]">
        <CommandEmpty>No se encontró nada.</CommandEmpty>
        {students.length > 0 && (
          <CommandGroup heading="Alumnos">
            {students.map((s) => (
              <CommandItem key={s.ci} value={`alumno-${s.ci}`} onSelect={() => go(`/alumnos/${s.ci}`)}>
                <UserIcon />
                <span className="truncate">
                  {s.firstName} {s.lastName}
                </span>
                {!s.active && <span className="text-xs text-muted-foreground">(finalizado)</span>}
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {settings.studentNumbers && s.fileNumber ? `Nº ${s.fileNumber} · ` : ''}CI {formatCi(s.ci)}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {shownScreens.length > 0 && (
          <CommandGroup heading="Pantallas">
            {shownScreens.map((s) => (
              <CommandItem key={s.to} value={`pantalla-${s.to}`} onSelect={() => go(s.to)}>
                <s.icon />
                {s.label}
                {s.shortcut && <CommandShortcut>{s.shortcut}</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  )
}
