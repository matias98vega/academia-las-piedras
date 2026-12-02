import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import type { Appointment } from '@shared/types'
import { addDays, endTime, toMinutes, WEEKDAYS_SHORT, weekdayIndex } from '@shared/agenda'
import { formatCi, formatDate, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { TablePagination, usePagination } from '@/components/table-pagination'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** Una fila: el alumno con su próxima clase y su próxima prueba. */
interface BoardRow {
  ci: string
  name: string
  lesson: Appointment | null
  exam: Appointment | null
}

/** Agrupa los turnos que vienen por alumno y se queda con el primero de cada tipo. Ordena por el más cercano. */
function boardRows(list: Appointment[]): BoardRow[] {
  const byCi = new Map<string, BoardRow>()
  for (const a of list) {
    const row = byCi.get(a.studentCi) ?? { ci: a.studentCi, name: a.studentName, lesson: null, exam: null }
    if (a.kind === 'exam') row.exam ??= a
    else row.lesson ??= a
    byCi.set(a.studentCi, row)
  }
  const first = (r: BoardRow) => [r.lesson, r.exam].filter(Boolean).map((a) => `${a!.date} ${a!.start}`).sort()[0]
  return [...byCi.values()].sort((a, b) => first(a).localeCompare(first(b)))
}

/** Día y hora de un turno, con "Hoy" / "Mañana" marcados, y el instructor abajo. */
function When({ a, today }: { a: Appointment | null; today: string }) {
  if (!a) return <span className="text-muted-foreground">—</span>
  const soon = a.date === today ? 'Hoy' : a.date === addDays(today, 1) ? 'Mañana' : null
  return (
    <span className="flex flex-col">
      <span className="flex items-center gap-2 tabular-nums">
        {soon ? (
          <Badge variant={soon === 'Hoy' ? 'default' : 'secondary'}>{soon}</Badge>
        ) : (
          <span>
            {WEEKDAYS_SHORT[weekdayIndex(a.date)]} {formatDate(a.date, true)}
          </span>
        )}
        <span>{a.start}</span>
      </span>
      {(a.instructorName || a.categoryName) && (
        <span className="text-xs text-muted-foreground">{[a.instructorName, a.categoryName && `Cat. ${a.categoryName}`].filter(Boolean).join(' · ')}</span>
      )}
    </span>
  )
}

/**
 * Pizarra: lo mismo que la pizarra de la pared de la academia, una vista rápida de cada alumno
 * con su próxima clase y su próxima prueba.
 */
export function WhiteboardPage() {
  const { dataVersion } = useApp()
  const navigate = useNavigate()
  const [list, setList] = React.useState<Appointment[] | null>(null)
  const today = todayIso()

  React.useEffect(() => {
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    void api.appointmentsList({ from: today, to: addDays(today, 366) }).then((l) =>
      // lo que viene: agendado y que todavía no terminó
      setList(l.filter((a) => a.status === 'scheduled' && (a.date > today || toMinutes(endTime(a.start, a.duration)) > nowMin)))
    )
  }, [dataVersion, today])

  const rows = React.useMemo(() => boardRows(list ?? []), [list])
  const pages = usePagination(rows, 'pizarra')

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader title="Pizarra" description="Cada alumno con su próxima clase y su próxima prueba, la más cercana primero." />
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Alumno</TableHead>
              <TableHead>Cédula</TableHead>
              <TableHead>Próxima clase</TableHead>
              <TableHead className="pr-4">Próxima prueba</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.rows.map((r) => (
              <TableRow key={r.ci} className="cursor-pointer" onClick={() => navigate(`/alumnos/${r.ci}`)}>
                <TableCell className="pl-4 font-medium">{r.name}</TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{formatCi(r.ci)}</TableCell>
                <TableCell>
                  <When a={r.lesson} today={today} />
                </TableCell>
                <TableCell className="pr-4">
                  <When a={r.exam} today={today} />
                </TableCell>
              </TableRow>
            ))}
            {list && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                  No hay clases ni pruebas agendadas.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <TablePagination p={pages} noun={['alumno', 'alumnos']} />
    </div>
  )
}
