import * as React from 'react'
import { Link } from 'react-router-dom'
import { ClipboardListIcon } from 'lucide-react'
import type { Appointment } from '@shared/types'
import { addDays, longDayLabel } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { PageSkeleton } from '@/components/page-skeleton'
import { useAgendaDialogs } from '@/components/agenda/use-agenda-dialogs'
import { AppointmentContextMenu } from '@/components/agenda/appointment-menu'
import { ExamInstanceBadge } from '@/components/agenda/exam-instance-badge'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/**
 * Pruebas: lo que la academia anota en la pizarra de la pared. Las pruebas agendadas que todavía
 * no se dieron, juntas por fecha, con la instancia de cada alumno (Pv, RP/Prac…). Cuando se carga
 * el resultado, sale de la lista (como cuando se borra de la pizarra).
 */
export function ExamsPage() {
  const { dataVersion } = useApp()
  const [list, setList] = React.useState<Appointment[] | null>(null)
  const today = todayIso()
  const reload = React.useCallback(
    () =>
      void api
        .appointmentsList({ from: today, to: addDays(today, 366) })
        .then((l) => setList(l.filter((a) => a.kind === 'exam' && a.status === 'scheduled' && !a.examResult))),
    [today]
  )
  React.useEffect(reload, [reload, dataVersion])
  const dialogs = useAgendaDialogs(reload)

  if (!list) return <PageSkeleton />

  // juntas por fecha (ya vienen ordenadas por día y hora)
  const days: [string, Appointment[]][] = []
  for (const a of list) {
    const last = days[days.length - 1]
    if (last && last[0] === a.date) last[1].push(a)
    else days.push([a.date, [a]])
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Pruebas"
        description="Las pruebas agendadas, juntas por fecha. Al cargar el resultado, la prueba sale de la lista. Clic derecho sobre una para más opciones."
      />

      {days.length === 0 ? (
        <Card>
          <Empty className="py-14">
            <EmptyHeader>
              <EmptyMedia>
                <ClipboardListIcon />
              </EmptyMedia>
              <EmptyTitle>No hay pruebas agendadas</EmptyTitle>
              <EmptyDescription>Las pruebas se agendan desde la Agenda.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {days.map(([date, exams]) => {
            const soon = date === today ? 'Hoy' : date === addDays(today, 1) ? 'Mañana' : null
            return (
              <Card key={date} className="animate-fade gap-3">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    {longDayLabel(date).replace(/^./, (c) => c.toUpperCase())}
                    {soon && <Badge variant={soon === 'Hoy' ? 'default' : 'secondary'}>{soon}</Badge>}
                    <span className="ml-auto text-sm font-normal text-muted-foreground">
                      {exams.length === 1 ? '1 prueba' : `${exams.length} pruebas`}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col">
                  {exams.map((a) => (
                    <AppointmentContextMenu key={a.id} a={a} actions={dialogs}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => dialogs.showDetails(a)}
                        onKeyDown={(e) => e.key === 'Enter' && dialogs.showDetails(a)}
                        className="-mx-2 flex cursor-pointer items-center gap-3 rounded-md border-b px-2 py-2.5 text-sm transition-colors last:border-0 hover:bg-accent/50 data-[state=open]:bg-muted"
                      >
                        <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{a.start}</span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <Link to={`/alumnos/${a.studentCi}`} onClick={(e) => e.stopPropagation()} className="w-fit max-w-full truncate font-medium hover:underline">
                            {a.studentName}
                          </Link>
                          <span className="truncate text-xs text-muted-foreground">
                            {[a.examInstanceDescription, a.categoryName && `Cat. ${a.categoryName}`].filter(Boolean).join(' · ') || 'Sin instancia'}
                          </span>
                        </span>
                        <ExamInstanceBadge a={a} className="shrink-0" />
                      </div>
                    </AppointmentContextMenu>
                  ))}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {dialogs.element}
    </div>
  )
}
