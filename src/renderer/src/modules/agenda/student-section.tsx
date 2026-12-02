import * as React from 'react'
import { CalendarPlusIcon, ClipboardCheckIcon } from 'lucide-react'
import { dayLabel, endTime } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { EXAM_MODE_LABELS } from '@shared/types'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useAsync } from '@/hooks/use-async'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge } from '@/components/agenda/appointment-details'
import { AppointmentContextMenu } from '@/components/agenda/appointment-menu'
import { useAgendaDialogs } from '@/components/agenda/use-agenda-dialogs'
import type { StudentSectionProps } from '../types'

/** Ficha del alumno: próximas clases y pruebas agendadas. */
export function UpcomingAppointments({ detail, course }: StudentSectionProps) {
  const student = detail.student
  const { data: upcoming = [], reload } = useAsync(
    () => api.appointmentsList({ from: todayIso(), to: '2999-12-31', studentCi: student.ci, includeCancelled: false }),
    [student.ci]
  )
  const agenda = useAgendaDialogs(reload)
  return (
    <>
      <Card className="gap-2">
        <CardHeader>
          <CardTitle>Próximas clases y pruebas</CardTitle>
          <CardAction className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => agenda.newAppointment({ kind: 'exam', studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
              <ClipboardCheckIcon /> Agendar prueba
            </Button>
            <Button variant="ghost" size="sm" onClick={() => agenda.newAppointment({ studentCi: student.ci, categoryId: course?.categoryId || undefined })}>
              <CalendarPlusIcon /> Agendar clase
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col">
          {upcoming.map((a) => (
            <AppointmentContextMenu key={a.id} a={a} actions={agenda}>
            <button
              type="button"
              onClick={() => agenda.showDetails(a)}
              className="flex animate-fade items-center gap-4 rounded-md border-b px-1 py-2.5 text-left text-sm transition-colors last:border-0 hover:bg-accent/50"
            >
              <span className="w-32 shrink-0 capitalize">{dayLabel(a.date)}</span>
              <span className="w-28 shrink-0 text-muted-foreground">
                {a.start} a {endTime(a.start, a.duration)}
              </span>
              <span className="flex-1 text-muted-foreground">
                {a.kind === 'exam' && (
                  <Badge className="mr-2 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
                    Prueba {a.examInstanceName ?? (a.examMode === 'theory_practice' ? 'teórica y práctica' : 'práctica')}
                  </Badge>
                )}
                {[a.instructorName, a.vehicleName, a.categoryName && `Cat. ${a.categoryName}`].filter(Boolean).join(' · ')}
              </span>
              {a.confirmationSentAt ? <Badge variant="success">Confirmado</Badge> : <Badge variant="warning">Sin confirmar</Badge>}
              <StatusBadge a={a} />
            </button>
            </AppointmentContextMenu>
          ))}
          {!upcoming.length && <p className="py-2 text-sm text-muted-foreground">No tiene clases agendadas.</p>}
        </CardContent>
      </Card>
      {agenda.element}
    </>
  )
}

/** Ficha del alumno: todas sus pruebas con el resultado. Solo aparece si rindió o tiene alguna agendada. */
export function ExamHistory({ detail }: StudentSectionProps) {
  const student = detail.student
  const { dataVersion } = useApp()
  const { data: all = [], reload } = useAsync(
    () => api.appointmentsList({ from: '2000-01-01', to: '2999-12-31', studentCi: student.ci }),
    [student.ci, dataVersion]
  )
  const agenda = useAgendaDialogs(reload)
  const exams = all.filter((a) => a.kind === 'exam').reverse()
  if (!exams.length) return null
  const today = todayIso()
  return (
    <>
      <Card className="gap-2">
        <CardHeader>
          <CardTitle>Pruebas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col">
          {exams.map((a) => (
            <AppointmentContextMenu key={a.id} a={a} actions={agenda}>
              <div className="flex items-center gap-4 border-b px-1 py-2.5 text-sm last:border-0">
                <span className="w-32 shrink-0 capitalize">{dayLabel(a.date)}</span>
                <span className="flex-1 text-muted-foreground">
                  {a.examInstanceName ? `${a.examInstanceName} · ` : ''}
                  {a.examMode ? EXAM_MODE_LABELS[a.examMode] : 'Prueba'}
                  {a.categoryName && ` · Cat. ${a.categoryName}`}
                  {a.examResult === 'failed' &&
                    a.examFailedPart &&
                    ` · le faltó ${a.examFailedPart === 'both' ? 'el teórico y el práctico' : a.examFailedPart === 'theory' ? 'el teórico' : 'el práctico'}`}
                </span>
                <StatusBadge a={a} />
                {a.date <= today && a.status !== 'cancelled' && (
                  <Button variant={a.examResult ? 'ghost' : 'outline'} size="sm" onClick={() => agenda.examResult(a)}>
                    {a.examResult ? 'Cambiar' : 'Cargar resultado'}
                  </Button>
                )}
              </div>
            </AppointmentContextMenu>
          ))}
        </CardContent>
      </Card>
      {agenda.element}
    </>
  )
}
