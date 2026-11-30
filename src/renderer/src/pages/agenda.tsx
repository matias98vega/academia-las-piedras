import * as React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BellIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardCheckIcon, ChevronDownIcon, PlusIcon, UserRoundSearchIcon, UserXIcon, XIcon } from 'lucide-react'
import { EXAM_MODE_LABELS } from '@shared/types'
import type { Appointment } from '@shared/types'
import { addDays, dayLabel, endTime, fromMinutes, longDayLabel, nextOpenDay, studentsWithoutNextClass, toMinutes, weekdayIndex, type WaitingCourse } from '@shared/agenda'
import { formatPhone, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { MonthCalendar, monthGridStart } from '@/components/agenda/month-calendar'
import { useAgendaDialogs, type AgendaActions } from '@/components/agenda/use-agenda-dialogs'
import { AppointmentContextMenu, NewAppointmentContextMenu } from '@/components/agenda/appointment-menu'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { CalendarSearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { AnimatedHeight } from '@/components/animated-height'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const PX_PER_MIN = 1.1 // 66 px por hora

function useNow(): Date {
  const [now, setNow] = React.useState(new Date())
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

function AppointmentBlock({ a, top, onClick, actions }: { a: Appointment; top: number; onClick: () => void; actions: AgendaActions }) {
  const height = Math.max(22, a.duration * PX_PER_MIN - 3)
  const compact = height < 50
  return (
    <AppointmentContextMenu a={a} actions={actions}>
    <button
      type="button"
      onClick={onClick}
      style={{ top, height }}
      className={cn(
        'absolute inset-x-1 flex animate-fade flex-col overflow-hidden rounded-md border px-2 py-1 text-left text-xs shadow-xs transition-[transform,box-shadow] hover:z-10 hover:shadow-md',
        a.status === 'no_show'
          ? // falta: tenue y en rojo, para que se note que el turno no se aprovechó
            'border-destructive/30 bg-destructive/5 text-muted-foreground hover:bg-destructive/10'
          : a.kind === 'exam'
          ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-400/10 dark:hover:bg-amber-400/15'
          : a.status === 'done'
            ? 'border-success/30 bg-success/10'
            : 'border-sky-200 bg-sky-50 hover:bg-sky-100 dark:border-sky-400/25 dark:bg-sky-400/10 dark:hover:bg-sky-400/15'
      )}
    >
      <span className={cn('flex items-center gap-1 font-medium', compact && 'truncate')}>
        {a.status === 'done' && a.examResult !== 'failed' && <CheckIcon className="size-3 shrink-0 text-success" />}
        {a.examResult === 'failed' && <XIcon className="size-3 shrink-0 text-destructive" aria-label="No aprobó" />}
        {a.status === 'no_show' && (
          <Hint label={a.noShowCharged ? 'No vino · se descontó la clase' : 'No vino'}>
            <UserXIcon className="size-3 shrink-0 text-destructive" aria-label="No vino" />
          </Hint>
        )}
        {a.kind === 'exam' && <ClipboardCheckIcon className="size-3 shrink-0 text-amber-700 dark:text-amber-300" />}
        <span className="truncate">{a.studentName}</span>
        {a.status === 'scheduled' && !a.confirmationSentAt && (
          <Hint label="Todavía no se le mandó la confirmación del turno">
            <span className="ml-auto size-2 shrink-0 rounded-full bg-brand-orange" aria-label="Sin confirmar" />
          </Hint>
        )}
      </span>
      {!compact && (
        <>
          <span className="text-muted-foreground">
            {a.start} a {endTime(a.start, a.duration)}
          </span>
          <span className={cn('truncate', a.kind === 'exam' ? 'font-medium text-amber-800 dark:text-amber-200' : 'text-muted-foreground')}>
            {a.kind === 'exam'
              ? `Prueba: ${a.examMode ? EXAM_MODE_LABELS[a.examMode].toLowerCase() : 'práctica'}`
              : [a.vehicleName, a.categoryName && `Cat. ${a.categoryName}`].filter(Boolean).join(' · ')}
          </span>
        </>
      )}
    </button>
    </AppointmentContextMenu>
  )
}

function DayView({
  date,
  appointments,
  onSlot,
  onOpen,
  actions
}: {
  date: string
  appointments: Appointment[]
  onSlot: (instructorId: number | null, start: string) => void
  onOpen: (a: Appointment) => void
  actions: AgendaActions
}) {
  const { settings, catalogs } = useApp()
  const now = useNow()
  const day = settings.workingHours[weekdayIndex(date)]
  const step = settings.agendaStep

  // rango visible: horario del día, ampliado si hay turnos por fuera
  let from = toMinutes(day?.open ? day.start : '08:00')
  let to = toMinutes(day?.open ? day.end : '20:00')
  for (const a of appointments) {
    from = Math.min(from, toMinutes(a.start))
    to = Math.max(to, toMinutes(a.start) + a.duration)
  }
  from = Math.floor(from / 60) * 60
  to = Math.ceil(to / 60) * 60
  const height = (to - from) * PX_PER_MIN

  const instructors = catalogs.instructors.filter((i) => i.active || appointments.some((a) => a.instructorId === i.id))
  const columns: { id: number | null; name: string }[] = instructors.map((i) => ({ id: i.id, name: i.name }))
  if (appointments.some((a) => a.instructorId === null)) columns.push({ id: null, name: 'Sin asignar' })

  const slots: number[] = []
  for (let m = from; m < to; m += step) slots.push(m)
  const hours: number[] = []
  for (let m = from; m <= to; m += 60) hours.push(m)

  const isToday = date === todayIso()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const openFrom = day?.open ? toMinutes(day.start) : -1
  const openTo = day?.open ? toMinutes(day.end) : -1

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-20 flex border-b bg-card">
        <div className="w-14 shrink-0" />
        {columns.map((c) => {
          const n = appointments.filter((a) => a.instructorId === c.id).length
          return (
            <div key={c.id ?? 'none'} className="flex flex-1 items-center justify-center gap-2 border-l py-2.5 text-sm font-medium">
              {c.name}
              <span className="text-xs font-normal text-muted-foreground">{n ? `${n} ${n === 1 ? 'clase' : 'clases'}` : 'libre'}</span>
            </div>
          )
        })}
      </div>
      <div className="relative flex" style={{ height }}>
        {/* horas */}
        <div className="relative w-14 shrink-0">
          {hours.map((m) => (
            <span key={m} className={cn('absolute right-2 text-xs text-muted-foreground', m === from ? 'translate-y-0.5' : '-translate-y-1/2')} style={{ top: (m - from) * PX_PER_MIN }}>
              {m < to ? fromMinutes(m) : ''}
            </span>
          ))}
        </div>
        {columns.map((c) => (
          <div key={c.id ?? 'none'} className="relative flex-1 border-l">
            {/* franjas clicables para agendar */}
            {slots.map((m) => {
              const closed = m < openFrom || m >= openTo
              return (
                <NewAppointmentContextMenu
                  key={m}
                  label={`${fromMinutes(m)} · ${c.name}`}
                  onClass={() => onSlot(c.id, fromMinutes(m))}
                  onExam={() => actions.newAppointment({ kind: 'exam', date, start: fromMinutes(m), instructorId: c.id })}
                >
                <button
                  type="button"
                  onClick={() => onSlot(c.id, fromMinutes(m))}
                  style={{ top: (m - from) * PX_PER_MIN, height: step * PX_PER_MIN }}
                  className={cn(
                    'group absolute inset-x-0 border-t text-left',
                    m % 60 === 0 ? 'border-border' : 'border-border/40 border-dashed',
                    closed ? 'bg-muted/60 dark:bg-muted/30' : 'hover:bg-accent/60'
                  )}
                  aria-label={`Agendar ${fromMinutes(m)} con ${c.name}`}
                >
                  <span className="hidden items-center gap-1 px-2 pt-1 text-xs text-muted-foreground group-hover:flex">
                    <PlusIcon className="size-3" /> {fromMinutes(m)}
                  </span>
                </button>
                </NewAppointmentContextMenu>
              )
            })}
            {appointments
              .filter((a) => a.instructorId === c.id)
              .map((a) => (
                <AppointmentBlock key={a.id} a={a} top={(toMinutes(a.start) - from) * PX_PER_MIN + 1} onClick={() => onOpen(a)} actions={actions} />
              ))}
          </div>
        ))}
        {isToday && nowMin >= from && nowMin <= to && (
          <div className="pointer-events-none absolute right-0 left-14 z-10 flex items-center" style={{ top: (nowMin - from) * PX_PER_MIN }}>
            <span className="-ml-1 size-2 rounded-full bg-brand-orange" />
            <span className="h-px flex-1 bg-brand-orange" />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Pruebas: las que ya pasaron y todavía no tienen resultado (para no olvidarse de cargarlo)
 * y el porcentaje de aprobados del año. Si no hay nada de eso, no aparece.
 */
function ExamsCard({ today, version, actions }: { today: string; version: number; actions: AgendaActions }) {
  const [pending, setPending] = React.useState<Appointment[]>([])
  const [stats, setStats] = React.useState({ passed: 0, failed: 0 })
  React.useEffect(() => {
    void api
      .appointmentsList({ from: addDays(today, -180), to: today })
      .then((l) => setPending(l.filter((a) => a.kind === 'exam' && a.status === 'scheduled' && !a.examResult).reverse()))
    void api.examStats(`${today.slice(0, 4)}-01-01`, today).then(setStats)
  }, [today, version])
  const total = stats.passed + stats.failed
  if (!pending.length && !total) return null
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheckIcon className="size-4" /> Pruebas
        </CardTitle>
        <CardDescription>
          {total
            ? `En ${today.slice(0, 4)}: ${stats.passed} aprobada${stats.passed === 1 ? '' : 's'} de ${total} (${Math.round((stats.passed / total) * 100)}%)`
            : 'Todavía no hay resultados cargados este año.'}
        </CardDescription>
      </CardHeader>
      {pending.length > 0 && (
        <CardContent className="flex flex-col">
          <span className="pb-1 text-xs font-medium text-muted-foreground">Falta cargar el resultado</span>
          {pending.map((a) => (
            <AppointmentContextMenu key={a.id} a={a} actions={actions}>
              <div className="flex items-center gap-3 border-b py-2 text-sm last:border-0">
                <span className="w-16 shrink-0 text-muted-foreground">{a.date === today ? 'Hoy' : a.date.slice(5).split('-').reverse().join('/')}</span>
                <span className="min-w-0 flex-1 truncate">{a.studentName}</span>
                <Button size="sm" variant="outline" onClick={() => actions.examResult(a)}>
                  Cargar
                </Button>
              </div>
            </AppointmentContextMenu>
          ))}
        </CardContent>
      )}
    </Card>
  )
}

/** "Hace 12 días", "ayer", "hoy". */
function agoLabel(days: number): string {
  if (days <= 0) return 'hoy'
  if (days === 1) return 'ayer'
  return `hace ${days} días`
}

/**
 * Alumnos con clases contratadas sin usar y ningún turno agendado: para llamarlos y agendar.
 * Se pliega junto con los recordatorios (uno abierto a la vez). No aparece si no hay nadie.
 */
function WaitingCard({ today, version, actions, open, onToggle }: { today: string; version: number; actions: AgendaActions; open: boolean; onToggle: () => void }) {
  const { settings } = useApp()
  const [rows, setRows] = React.useState<WaitingCourse[]>([])
  React.useEffect(() => {
    void Promise.all([api.studentsList({ status: 'active' }), api.appointmentsList({ from: today, to: addDays(today, 730) })]).then(([students, upcoming]) =>
      setRows(studentsWithoutNextClass(students, upcoming, today))
    )
  }, [today, version])
  if (!rows.length) return null
  const people = new Set(rows.map((r) => r.student.ci)).size
  return (
    <Card className="gap-0 py-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 rounded-xl px-6 py-4 text-left transition-colors hover:bg-accent/40">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 leading-none font-semibold">
            <UserRoundSearchIcon className="size-4" /> Sin próxima clase
          </span>
          <span className="text-sm text-muted-foreground">
            {people === 1 ? '1 alumno tiene' : `${people} alumnos tienen`} clases contratadas y nada agendado
          </span>
        </span>
        <ChevronDownIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <AnimatedHeight duration={240}>
        {open && (
          <CardContent className="flex flex-col pb-4">
            {rows.map((r) => (
              <div key={`${r.student.ci}-${r.course.categoryId}`} className="flex items-center gap-3 border-b py-2 text-sm last:border-0">
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link to={`/alumnos/${r.student.ci}`} className="truncate font-medium hover:underline">
                    {r.student.firstName} {r.student.lastName}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {r.student.courses.length > 1 && `Cat. ${r.course.categoryName} · `}
                    {r.remaining === 1 ? 'le queda 1 clase' : `le quedan ${r.remaining} clases`} · {r.neverCame ? `se anotó ${agoLabel(r.days)}` : `última clase ${agoLabel(r.days)}`}
                  </span>
                  {r.student.phone && <span className="text-xs text-muted-foreground">{formatPhone(r.student.phone, settings.countryCode)}</span>}
                </span>
                <Hint label="Agendarle una clase">
                  <Button size="sm" variant="outline" onClick={() => actions.newAppointment({ studentCi: r.student.ci, categoryId: r.course.categoryId })}>
                    Agendar
                  </Button>
                </Hint>
              </div>
            ))}
          </CardContent>
        )}
      </AnimatedHeight>
    </Card>
  )
}

/**
 * Recordatorios de un día. Se pliegan: en la Agenda se muestra abierto uno a la vez (hoy o el
 * próximo día hábil) para no ocupar tanto alto; el otro queda como un título con su resumen.
 */
function Reminders({
  date,
  today,
  onSend,
  version,
  actions,
  open,
  onToggle,
  onPending
}: {
  date: string
  today: string
  onSend: (a: Appointment) => void
  version: number
  actions: AgendaActions
  open: boolean
  onToggle: () => void
  /** Avisa cuántos faltan enviar (para elegir cuál abrir de entrada). */
  onPending?: (n: number) => void
}) {
  const [list, setList] = React.useState<Appointment[] | null>(null)
  const now = useNow()
  React.useEffect(() => {
    void api.appointmentsList({ from: date, to: date }).then((l) => setList(l.filter((a) => a.status === 'scheduled')))
  }, [date, version])
  const isToday = date === today
  // hoy: lo que ya empezó no necesita recordatorio
  const passed = (a: Appointment) => isToday && toMinutes(a.start) <= now.getHours() * 60 + now.getMinutes()
  const items = list ?? []
  const pending = items.filter((a) => !a.reminderSentAt && !passed(a)).length
  React.useEffect(() => {
    if (list) onPending?.(pending)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, pending])
  const title = isToday ? 'Recordatorios de hoy' : `Recordatorios para ${date === addDays(today, 1) ? 'mañana' : `el ${dayLabel(date)}`}`
  return (
    <Card className="gap-0 py-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 rounded-xl px-6 py-4 text-left transition-colors hover:bg-accent/40">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 leading-none font-semibold">
            <BellIcon className="size-4" /> {title}
          </span>
          <span className="text-sm text-muted-foreground">
            {items.length === 0 ? (isToday ? 'No hay clases agendadas para hoy.' : 'No hay clases agendadas para ese día.') : pending ? `${pending} sin enviar` : 'Nada pendiente'}
          </span>
        </span>
        <ChevronDownIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <AnimatedHeight duration={240}>
      {open && items.length > 0 && (
        <CardContent className="flex flex-col pb-4">
          {items.map((a) => (
            <AppointmentContextMenu key={a.id} a={a} actions={actions}>
            <div className="flex animate-fade items-center gap-3 border-b py-2 text-sm last:border-0">
              <span className="w-11 text-muted-foreground">{a.start}</span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                {a.kind === 'exam' && (
                  <Hint label="Prueba de manejo">
                    <ClipboardCheckIcon className="size-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-label="Prueba" />
                  </Hint>
                )}
                <span className="truncate">{a.studentName}</span>
              </span>
              {a.reminderSentAt ? (
                <Badge variant="success">
                  <CheckIcon /> Enviado
                </Badge>
              ) : passed(a) ? (
                <span className="text-xs text-muted-foreground">Ya empezó</span>
              ) : (
                <Hint label={a.studentPhone ? 'Mandarle el recordatorio del turno por WhatsApp' : 'No se puede: falta el celular del alumno'}>
                  <span className="inline-flex">
                    <Button size="sm" variant="outline" disabled={!a.studentPhone} onClick={() => onSend(a)}>
                      {a.studentPhone ? 'Enviar' : 'Sin celular'}
                    </Button>
                  </span>
                </Hint>
              )}
            </div>
            </AppointmentContextMenu>
          ))}
        </CardContent>
      )}
      </AnimatedHeight>
    </Card>
  )
}

export function AgendaPage() {
  const { settings, dataVersion } = useApp()
  const [params, setParams] = useSearchParams()
  const today = todayIso()
  const selected = params.get('dia') ?? today
  const [month, setMonth] = React.useState(selected.slice(0, 7) + '-01')
  const [appointments, setAppointments] = React.useState<Appointment[]>([])
  const [counts, setCounts] = React.useState<Record<string, number>>({})
  const [tick, setTick] = React.useState(0)
  const reload = React.useCallback(() => setTick((t) => t + 1), [])
  const dialogs = useAgendaDialogs(reload)
  // recordatorios: uno abierto a la vez. De entrada, hoy si quedan por mandar; si no, el próximo día.
  // undefined = todavía no se decidió; null = los dos cerrados.
  const [openReminders, setOpenReminders] = React.useState<'today' | 'next' | 'waiting' | null | undefined>(undefined)

  const select = (iso: string) => {
    setParams({ dia: iso }, { replace: true })
    if (iso.slice(0, 7) !== month.slice(0, 7)) setMonth(iso.slice(0, 7) + '-01')
  }

  React.useEffect(() => {
    void api.appointmentsList({ from: selected, to: selected }).then(setAppointments)
  }, [selected, tick, dataVersion])

  React.useEffect(() => {
    const start = monthGridStart(month)
    void api.appointmentCounts(start, addDays(start, 41)).then(setCounts)
  }, [month, tick, dataVersion])

  const day = settings.workingHours[weekdayIndex(selected)]

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Agenda"
        description="Tocá un espacio libre para agendar. Clic derecho para más opciones."
        actions={
          <>
            <Button variant="outline" onClick={() => dialogs.newAppointment({ date: selected, kind: 'exam' })}>
              <ClipboardCheckIcon /> Agendar prueba
            </Button>
            <Button onClick={() => dialogs.newAppointment({ date: selected })}>
              <PlusIcon /> Agendar clase
            </Button>
          </>
        }
      />
      <div className="flex items-start gap-6">
        <div className="flex w-80 shrink-0 flex-col gap-4">
          <Card className="py-4">
            <CardContent className="px-4">
              <MonthCalendar
                month={month}
                selected={selected}
                today={today}
                counts={counts}
                hours={settings.workingHours}
                onSelect={select}
                onMonthChange={setMonth}
                wrapDay={(iso, node) => (
                  <NewAppointmentContextMenu
                    label={longDayLabel(iso)}
                    onClass={() => dialogs.newAppointment({ date: iso })}
                    onExam={() => dialogs.newAppointment({ date: iso, kind: 'exam' })}
                    extra={
                      <>
                        <ContextMenuSeparator />
                        <ContextMenuItem onSelect={() => select(iso)}>
                          <CalendarSearchIcon /> Ver el día
                        </ContextMenuItem>
                      </>
                    }
                  >
                    {node}
                  </NewAppointmentContextMenu>
                )}
              />
            </CardContent>
          </Card>
          <Reminders
            date={today}
            today={today}
            version={tick + dataVersion}
            onSend={(a) => dialogs.sendMessage(a, 'reminder')}
            actions={dialogs}
            open={openReminders === 'today'}
            onToggle={() => setOpenReminders((o) => (o === 'today' ? null : 'today'))}
            onPending={(n) => setOpenReminders((o) => (o === undefined ? (n > 0 ? 'today' : 'next') : o))}
          />
          <Reminders
            date={nextOpenDay(today, settings.workingHours)}
            today={today}
            version={tick + dataVersion}
            onSend={(a) => dialogs.sendMessage(a, 'reminder')}
            actions={dialogs}
            open={openReminders === 'next'}
            onToggle={() => setOpenReminders((o) => (o === 'next' ? null : 'next'))}
          />
          <WaitingCard
            today={today}
            version={tick + dataVersion}
            actions={dialogs}
            open={openReminders === 'waiting'}
            onToggle={() => setOpenReminders((o) => (o === 'waiting' ? null : 'waiting'))}
          />
          <ExamsCard today={today} version={tick + dataVersion} actions={dialogs} />
        </div>

        <Card className="min-w-0 flex-1 gap-0 overflow-hidden py-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
            <div className="flex flex-col">
              <span key={selected} className="animate-fade font-semibold">
                {longDayLabel(selected)}
                {selected === today && <span className="ml-2 text-sm font-normal text-muted-foreground">· hoy</span>}
              </span>
              <span className="text-xs text-muted-foreground">
                {day?.open ? `Abierto de ${day.start} a ${day.end}` : 'La academia figura cerrada este día'} · {appointments.length}{' '}
                {appointments.length === 1 ? 'clase agendada' : 'clases agendadas'}
                {appointments.some((a) => a.kind === 'exam') && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    · <span className="size-2 rounded-sm border border-amber-400 bg-amber-100 dark:bg-amber-400/30" /> prueba
                  </span>
                )}
                {appointments.some((a) => a.status === 'scheduled' && !a.confirmationSentAt) && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    · <span className="size-2 rounded-full bg-brand-orange" /> sin confirmar
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" onClick={() => select(today)} disabled={selected === today}>
                Hoy
              </Button>
              <Hint label="Día anterior">
                <Button variant="ghost" size="icon" className="size-8" onClick={() => select(addDays(selected, -1))} aria-label="Día anterior">
                  <ChevronLeftIcon />
                </Button>
              </Hint>
              <Hint label="Día siguiente">
                <Button variant="ghost" size="icon" className="size-8" onClick={() => select(addDays(selected, 1))} aria-label="Día siguiente">
                  <ChevronRightIcon />
                </Button>
              </Hint>
            </div>
          </div>
          <div key={selected} className="animate-fade">
            <DayView
              date={selected}
              appointments={appointments}
              onSlot={(instructorId, start) => dialogs.newAppointment({ date: selected, start, instructorId })}
              onOpen={dialogs.showDetails}
              actions={dialogs}
            />
          </div>
        </Card>
      </div>
      {dialogs.element}
    </div>
  )
}
