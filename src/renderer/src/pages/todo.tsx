import * as React from 'react'
import { Link } from 'react-router-dom'
import {
  BellIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  CalendarX2Icon,
  ClipboardCheckIcon,
  FileBadgeIcon,
  PartyPopperIcon,
  SendIcon,
  UserRoundSearchIcon,
  WalletIcon
} from 'lucide-react'
import type { Appointment } from '@shared/types'
import { addDays, endTime } from '@shared/agenda'
import { formatDate, todayIso } from '@shared/format'
import { formatMoney, permitWhenLabel } from '@shared/message'
import { todoCount, type TodoList } from '@shared/todo'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { PageSkeleton } from '@/components/page-skeleton'
import { useAgendaDialogs } from '@/components/agenda/use-agenda-dialogs'
import { StudentMessageDialog, type StudentMessageTarget } from '@/components/student-message-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/** "Hoy", "Mañana", "Ayer" o "05/12". */
function dayShort(iso: string, today: string): string {
  if (iso === today) return 'Hoy'
  if (iso === addDays(today, 1)) return 'Mañana'
  if (iso === addDays(today, -1)) return 'Ayer'
  return formatDate(iso, true)
}

/** Una tarjeta de la pantalla: un tipo de pendiente con su lista. No aparece si está vacía. */
function Section({
  icon: Icon,
  title,
  description,
  count,
  urgent,
  children
}: {
  icon: React.ElementType
  title: string
  description: string
  count: number
  /** Lo que conviene resolver primero (borde e ícono en naranja). */
  urgent?: boolean
  children: React.ReactNode
}) {
  if (!count) return null
  return (
    <Card className={cn('animate-fade gap-3', urgent && 'border-warning/50')}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className={cn('size-4', urgent && 'text-warning')} />
          {title}
          <Badge variant="secondary" className="ml-1 tabular-nums">
            {count}
          </Badge>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col">{children}</CardContent>
    </Card>
  )
}

/** Una fila: cuándo, quién, el detalle y el botón para resolverlo. */
function Row({ when, title, detail, action }: { when?: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b py-2.5 text-sm last:border-0">
      {when !== undefined && <span className="w-14 shrink-0 text-muted-foreground tabular-nums">{when}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      <span className="shrink-0">{action}</span>
    </div>
  )
}

const StudentLink = ({ ci, name }: { ci: string; name: string }) => (
  <Link to={`/alumnos/${ci}`} className="hover:underline">
    {name}
  </Link>
)

const whenAt = (a: Appointment, today: string) => (
  <span className="flex flex-col leading-tight">
    <span>{dayShort(a.date, today)}</span>
    <span className="text-xs">{a.start}</span>
  </span>
)

/** Para hacer: todo lo pendiente en un solo lugar, para ponerse al día. */
export function TodoPage() {
  const { settings, dataVersion } = useApp()
  const [data, setData] = React.useState<TodoList | null>(null)
  const [msg, setMsg] = React.useState<StudentMessageTarget | null>(null)
  const reload = React.useCallback(() => void api.todoList().then(setData), [])
  React.useEffect(reload, [reload, dataVersion])
  const dialogs = useAgendaDialogs(reload)
  const today = todayIso()

  if (!data) return <PageSkeleton />
  const total = todoCount(data)
  const cur = settings.currency

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Para hacer"
        description={
          total ? `${total === 1 ? 'Hay 1 cosa pendiente' : `Hay ${total} cosas pendientes`}. Lo más urgente va primero.` : 'Todo lo que queda pendiente aparece acá.'
        }
      />

      {total === 0 ? (
        <Card>
          <Empty className="py-14">
            <EmptyHeader>
              <EmptyMedia>
                <CalendarCheckIcon />
              </EmptyMedia>
              <EmptyTitle>Estás al día</EmptyTitle>
              <EmptyDescription>No hay clases para reagendar, mensajes por mandar ni resultados por cargar.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Section
            icon={CalendarX2Icon}
            urgent
            title="Clases para reagendar"
            description="Caen en una ausencia del instructor: cambiá el día o el instructor."
            count={data.reschedule.length}
          >
            {data.reschedule.map(({ appointment: a, absence }) => (
              <Row
                key={a.id}
                when={whenAt(a, today)}
                title={<StudentLink ci={a.studentCi} name={a.studentName} />}
                detail={`${absence.instructorName}: ${absence.reason || 'no está'}`}
                action={
                  <Button size="sm" variant="outline" onClick={() => dialogs.edit(a)}>
                    Reagendar
                  </Button>
                }
              />
            ))}
          </Section>

          <Section
            icon={ClipboardCheckIcon}
            urgent
            title="Resultados de pruebas"
            description="Pruebas que ya pasaron y falta cargar si aprobó."
            count={data.examResults.length}
          >
            {data.examResults.map((a) => (
              <Row
                key={a.id}
                when={whenAt(a, today)}
                title={<StudentLink ci={a.studentCi} name={a.studentName} />}
                detail={a.categoryName ? `Categoría ${a.categoryName}` : 'Prueba'}
                action={
                  <Button size="sm" variant="outline" onClick={() => dialogs.examResult(a)}>
                    Cargar
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={BellIcon} title="Recordatorios" description="Clases de hoy y del próximo día hábil sin el recordatorio." count={data.reminders.length}>
            {data.reminders.map((a) => (
              <Row
                key={a.id}
                when={whenAt(a, today)}
                title={<StudentLink ci={a.studentCi} name={a.studentName} />}
                detail={`${a.kind === 'exam' ? 'Prueba' : 'Clase'} de ${a.start} a ${endTime(a.start, a.duration)}${a.instructorName ? ` · ${a.instructorName}` : ''}`}
                action={
                  <Button size="sm" variant="outline" onClick={() => dialogs.sendMessage(a, 'reminder')}>
                    Enviar
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={FileBadgeIcon} title="Avisos de permiso" description="Permisos de práctica que vencen pronto o ya vencieron." count={data.permits.length}>
            {data.permits.map((p) => (
              <Row
                key={`${p.studentCi}-${p.categoryId}`}
                title={<StudentLink ci={p.studentCi} name={p.studentName} />}
                detail={
                  <span className={cn(p.daysLeft < 0 && 'text-destructive')}>
                    Categoría {p.categoryName} · {permitWhenLabel(p.daysLeft)}
                    {p.lastNoticeAt ? ' · ya se le avisó' : ''}
                  </span>
                }
                action={
                  <Button size="sm" variant="outline" disabled={!p.studentPhone} onClick={() => setMsg({ kind: 'permit', ci: p.studentCi, name: p.studentName, ref: String(p.categoryId) })}>
                    {p.studentPhone ? 'Avisar' : 'Sin celular'}
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={SendIcon} title="Resúmenes de clase" description="Clases cargadas que todavía no se le mandaron al alumno." count={data.lessonSends.length}>
            {data.lessonSends.map((p) => (
              <Row
                key={p.lessonId}
                when={dayShort(p.date, today)}
                title={<StudentLink ci={p.studentCi} name={p.studentName} />}
                detail={`Clase ${p.number}${p.classTypeName ? ` · ${p.classTypeName}` : ''}${p.hasPhone ? '' : ' · falta el celular'}`}
                action={
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/clases/${p.lessonId}/enviar`}>Revisar y enviar</Link>
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={CalendarCheckIcon} title="Confirmaciones" description="Turnos de las próximas 2 semanas sin la confirmación por WhatsApp." count={data.confirmations.length}>
            {data.confirmations.map((a) => (
              <Row
                key={a.id}
                when={whenAt(a, today)}
                title={<StudentLink ci={a.studentCi} name={a.studentName} />}
                detail={`${a.kind === 'exam' ? 'Prueba' : 'Clase'}${a.instructorName ? ` con ${a.instructorName}` : ''}`}
                action={
                  <Button size="sm" variant="outline" onClick={() => dialogs.sendMessage(a, 'appointment')}>
                    Confirmar
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={PartyPopperIcon} title="Felicitaciones" description="Aprobaron la prueba y todavía no se los felicitó." count={data.congrats.length}>
            {data.congrats.map((a) => (
              <Row
                key={a.id}
                when={dayShort(a.date, today)}
                title={<StudentLink ci={a.studentCi} name={a.studentName} />}
                detail={a.categoryName ? `Aprobó la categoría ${a.categoryName}` : 'Aprobó la prueba'}
                action={
                  <Button size="sm" variant="outline" onClick={() => setMsg({ kind: 'exam_passed', ci: a.studentCi, name: a.studentName, ref: String(a.id) })}>
                    Felicitar
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={WalletIcon} title="Pagos por recordar" description="Deben algo y no se les recordó en la última semana." count={data.debts.length}>
            {data.debts.map((d) => (
              <Row
                key={d.studentCi}
                title={<StudentLink ci={d.studentCi} name={d.studentName} />}
                detail={`Debe ${formatMoney(d.balance, cur)}${d.lastNoticeAt ? ` · último aviso ${formatDate(d.lastNoticeAt.slice(0, 10), true)}` : ''}`}
                action={
                  <Button size="sm" variant="outline" disabled={!d.studentPhone} onClick={() => setMsg({ kind: 'payment', ci: d.studentCi, name: d.studentName })}>
                    {d.studentPhone ? 'Recordar' : 'Sin celular'}
                  </Button>
                }
              />
            ))}
          </Section>

          <Section icon={UserRoundSearchIcon} title="Sin próxima clase" description="Tienen clases contratadas y nada agendado: conviene llamarlos." count={data.waiting.length}>
            {data.waiting.map((r) => (
              <Row
                key={`${r.student.ci}-${r.course.categoryId}`}
                title={<StudentLink ci={r.student.ci} name={`${r.student.firstName} ${r.student.lastName}`} />}
                detail={`${r.student.courses.length > 1 ? `Cat. ${r.course.categoryName} · ` : ''}${r.remaining === 1 ? 'le queda 1 clase' : `le quedan ${r.remaining} clases`}`}
                action={
                  <Button size="sm" variant="outline" onClick={() => dialogs.newAppointment({ studentCi: r.student.ci, categoryId: r.course.categoryId })}>
                    <CalendarPlusIcon /> Agendar
                  </Button>
                }
              />
            ))}
          </Section>
        </div>
      )}

      {dialogs.element}
      <StudentMessageDialog target={msg} onOpenChange={(o) => !o && setMsg(null)} onSent={reload} />
    </div>
  )
}
