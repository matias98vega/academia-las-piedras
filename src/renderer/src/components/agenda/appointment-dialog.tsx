import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, CircleAlertIcon, MessageCircleIcon } from 'lucide-react'
import type { Appointment, AppointmentInput, AppointmentKind, CatalogItem, ExamMode, InstructorAbsence, StudentSummary } from '@shared/types'
import { EXAM_MODE_LABELS, nextExamMode } from '@shared/types'
import { absenceAt, absenceMessage, conflictMessages, endTime, findConflicts, outsideHours, timeOptions, weekdayIndex, weeklyDates, WEEKDAYS_SHORT } from '@shared/agenda'
import { formatDate, validatePhone } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StudentPicker } from './student-picker'
import { useModuleEnabled } from '@/modules/enabled'
import { DatePicker } from '@/components/date-picker'

const NONE = 'none'
const DURATIONS = [30, 45, 60, 90, 120]
const WEEK_COUNTS = [2, 3, 4, 5, 6, 8, 10, 12]

/** Cómo le fue en la última prueba de la categoría, para ayudar a elegir la instancia. */
function lastExamText(list: Appointment[]): string {
  const exams = list.filter((a) => a.kind === 'exam' && a.status !== 'cancelled').sort((x, y) => x.date.localeCompare(y.date))
  const last = exams.pop()
  if (!last) return 'Es su primera prueba en esta categoría.'
  const when = formatDate(last.date, true)
  if (last.examResult === 'passed') return `La última (${when}) la aprobó.`
  if (last.examResult === 'failed') {
    const part = last.examMode !== 'theory_practice' || last.examFailedPart === 'practice' ? 'el práctico' : last.examFailedPart === 'theory' ? 'el teórico' : 'el teórico y el práctico'
    return `En la última (${when}) no aprobó ${part}.`
  }
  return `Tiene una prueba agendada el ${when}.`
}

/** "Ma 02/12" */
const shortDay = (iso: string) => `${WEEKDAYS_SHORT[weekdayIndex(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export interface AppointmentDraft extends Partial<AppointmentInput> {
  id?: number
}

/** Busca el resumen de un alumno por cédula (para precargarlo en el buscador). */
async function findStudent(ci: string): Promise<StudentSummary | null> {
  const list = await api.studentsList({ search: ci, status: 'all' })
  return list.find((s) => s.ci === ci) ?? null
}

/** Cursos que el alumno está haciendo ahora (le quedan clases). */
function activeCourses(s: StudentSummary | null) {
  return (s?.courses ?? []).filter((c) => c.categoryId && c.done < c.contracted)
}

/** Categoría que corresponde sin preguntar: el curso en marcha, o el último que hizo. */
function defaultCategory(s: StudentSummary | null): number | null {
  if (!s) return null
  const active = activeCourses(s)
  return active[0]?.categoryId || s.courses[s.courses.length - 1]?.categoryId || s.categoryId
}

/** Vehículos que sirven para una categoría (sin categorías marcadas = sirve para todas). */
function vehiclesFor(all: CatalogItem[], categoryId: number | null): CatalogItem[] {
  return all.filter((v) => v.active && (!categoryId || !v.categoryIds?.length || v.categoryIds.includes(categoryId)))
}

const durationLabel = (d: number) => (d < 60 ? `${d} min` : d % 60 ? `${Math.floor(d / 60)} h ${d % 60} min` : `${d / 60} h`)

export function AppointmentDialog({
  open,
  onOpenChange,
  draft,
  onSaved
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  draft: AppointmentDraft | null
  /** notify = el usuario eligió "Guardar y avisar por WhatsApp"; series = todos los turnos si se repite */
  onSaved: (a: Appointment, notify: boolean, series?: Appointment[]) => void
}) {
  const { settings, catalogs } = useApp()
  const editing = !!draft?.id
  const kind: AppointmentKind = draft?.kind === 'exam' ? 'exam' : 'class'
  const isExam = kind === 'exam'
  const [student, setStudent] = React.useState<StudentSummary | null>(null)
  const [date, setDate] = React.useState('')
  const [start, setStart] = React.useState('')
  const [duration, setDuration] = React.useState(String(settings.defaultDuration))
  const [categoryId, setCategoryId] = React.useState(NONE)
  const [instructorId, setInstructorId] = React.useState(NONE)
  const [vehicleId, setVehicleId] = React.useState(NONE)
  const [typeId, setTypeId] = React.useState(NONE)
  const [examMode, setExamMode] = React.useState<ExamMode>('theory_practice')
  // instancia de la prueba (Pv, RP/Prac…): se pregunta siempre; de ella sale qué rinde
  const [instanceId, setInstanceId] = React.useState(NONE)
  const [lastExam, setLastExam] = React.useState<string | null>(null)
  const [notes, setNotes] = React.useState('')
  const [sameDay, setSameDay] = React.useState<Appointment[]>([])
  const [saving, setSaving] = React.useState(false)
  // ausencias de los instructores (licencias, días libres): esos horarios no se ofrecen
  const [absences, setAbsences] = React.useState<InstructorAbsence[]>([])
  React.useEffect(() => {
    if (open) void api.absencesList({ from: '0000-01-01', to: '9999-12-31' }).then(setAbsences)
  }, [open])
  // turnos que se repiten: cada semana, en estos días (0 = lunes), durante tantas semanas
  const [repeat, setRepeat] = React.useState(false)
  const [repeatDays, setRepeatDays] = React.useState<number[]>([])
  const [weeks, setWeeks] = React.useState('4')
  const [skipped, setSkipped] = React.useState<string[]>([]) // fechas que se sacaron a mano
  const [rangeAppts, setRangeAppts] = React.useState<Appointment[]>([])
  const [permitByDate, setPermitByDate] = React.useState<Record<string, string | null>>({})

  // cargar el borrador al abrir
  React.useEffect(() => {
    if (!open || !draft) return
    setDate(draft.date ?? '')
    setStart(draft.start ?? '')
    setDuration(String(draft.duration ?? settings.defaultDuration))
    // en una prueba nueva, "Lo acompaña" arranca sin asignar; en una clase, el primer instructor activo
    setInstructorId(
      draft.instructorId ? String(draft.instructorId) : draft.kind === 'exam' ? NONE : String(catalogs.instructors.find((i) => i.active)?.id ?? NONE)
    )
    setVehicleId(draft.vehicleId ? String(draft.vehicleId) : NONE)
    setTypeId(draft.classTypeId ? String(draft.classTypeId) : String(catalogs.class_types.find((c) => c.active)?.id ?? NONE))
    setExamMode(draft.examMode ?? 'theory_practice')
    setInstanceId(draft.examInstanceId ? String(draft.examInstanceId) : NONE)
    setLastExam(null)
    setNotes(draft.notes ?? '')
    setCategoryId(draft.categoryId ? String(draft.categoryId) : NONE)
    setRepeat(false)
    setWeeks('4')
    setSkipped([])
    setStudent(null)
    if (draft.studentCi) void findStudent(draft.studentCi).then(setStudent)
  }, [open, draft, settings.defaultDuration, catalogs.instructors, catalogs.class_types])

  // al elegir alumno (turno nuevo): categoría, vehículo de la última vez y, si es prueba, qué prueba le toca
  React.useEffect(() => {
    if (!student || editing) return
    const cat = draft?.categoryId ?? defaultCategory(student)
    setCategoryId(cat ? String(cat) : NONE)
    void api.appointmentsList({ from: '2000-01-01', to: '2999-12-31', studentCi: student.ci }).then((list) => {
      const sameCat = list.filter((a) => a.categoryId === cat)
      const lastVehicle = [...sameCat].reverse().find((a) => a.vehicleId)?.vehicleId
      if (lastVehicle && vehiclesFor(catalogs.vehicles, cat).some((v) => v.id === lastVehicle)) setVehicleId(String(lastVehicle))
      // qué prueba le toca según la última que rindió en esta categoría (si el teórico ya lo aprobó, solo práctico)
      if (isExam) {
        setExamMode(nextExamMode(sameCat))
        setLastExam(lastExamText(sameCat))
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student])

  // turnos del día elegido, para ver choques
  React.useEffect(() => {
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setSameDay([])
    void api.appointmentsList({ from: date, to: date }).then(setSameDay)
  }, [open, date])

  const catNum = categoryId === NONE ? null : Number(categoryId)
  const vehicleChoices = vehiclesFor(catalogs.vehicles, catNum)

  // vehículo: si hay uno solo para esa categoría se asigna solo; si el elegido no sirve, se cambia
  React.useEffect(() => {
    if (!open) return
    const ids = vehicleChoices.map((v) => String(v.id))
    if (vehicleChoices.length === 0) setVehicleId(NONE)
    else if (vehicleChoices.length === 1) setVehicleId(ids[0])
    else if (!ids.includes(vehicleId)) setVehicleId(ids[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId, catalogs.vehicles])

  const dur = Number(duration)
  const instr = instructorId === NONE ? null : Number(instructorId)
  const veh = vehicleId === NONE ? null : Number(vehicleId)
  const probe = (over: Partial<AppointmentInput>) =>
    findConflicts(sameDay, { id: draft?.id, date, start, duration: dur, instructorId: instr, vehicleId: veh, studentCi: student?.ci ?? '', ...over })

  const awayFor = (instructorId: number | null, t: string, d: string) => absenceAt(absences, instructorId, d, t, dur)
  const away = start && date ? awayFor(instr, start, date) : null
  const conflicts = start && date ? [...conflictMessages(probe({})), ...(away ? [absenceMessage(away)] : [])] : []

  // ---- repetir cada semana ----
  const canRepeat = !editing && !isExam
  const repeating = canRepeat && repeat && !!date
  const seriesDates = React.useMemo(() => (repeating ? weeklyDates(date, repeatDays, Number(weeks)) : []), [repeating, date, repeatDays, weeks])
  const seriesKey = seriesDates.join(',')
  // el día de la fecha elegida siempre es parte de la serie
  React.useEffect(() => {
    if (repeat && date && !repeatDays.includes(weekdayIndex(date))) setRepeatDays((d) => [...d, weekdayIndex(date)])
  }, [repeat, date, repeatDays])
  React.useEffect(() => {
    if (!seriesDates.length) return setRangeAppts([])
    void api.appointmentsList({ from: seriesDates[0], to: seriesDates[seriesDates.length - 1] }).then(setRangeAppts)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey])
  const series = seriesDates.map((d) => {
    const offDay = start ? awayFor(instr, start, d) : null
    const clash = start
      ? [
          ...conflictMessages(findConflicts(rangeAppts.filter((a) => a.date === d), { date: d, start, duration: dur, instructorId: instr, vehicleId: veh, studentCi: student?.ci ?? '' })),
          ...(offDay ? [absenceMessage(offDay)] : [])
        ]
      : []
    const warn = (start ? outsideHours(settings.workingHours, d, start, dur) : null) ?? permitByDate[d] ?? null
    return { date: d, conflict: clash[0] ?? null, warn, included: !clash.length && !skipped.includes(d) }
  })
  const chosen = series.filter((s) => s.included).map((s) => s.date)
  const toggleSkip = (d: string) => setSkipped((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]))
  const permitsOn = useModuleEnabled('permits')
  const [permitWarning, setPermitWarning] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!open || !permitsOn || !student || categoryId === NONE || !date) return setPermitWarning(null)
    void api.permitWarning(student.ci, Number(categoryId), date).then(setPermitWarning)
  }, [open, permitsOn, student, categoryId, date])
  const hoursWarning = start && date ? outsideHours(settings.workingHours, date, start, dur) : null
  // permiso: en una serie se revisa fecha por fecha
  React.useEffect(() => {
    if (!permitsOn || !student || categoryId === NONE || !seriesDates.length) return setPermitByDate({})
    let alive = true
    void Promise.all(seriesDates.map((d) => api.permitWarning(student.ci, Number(categoryId), d))).then((r) => {
      if (alive) setPermitByDate(Object.fromEntries(seriesDates.map((d, i) => [d, r[i]])))
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permitsOn, student, categoryId, seriesKey])

  const day = date ? settings.workingHours[weekdayIndex(date)] : undefined
  const times = timeOptions(day?.open ? day.start : '07:00', day?.open ? day.end : '21:00', settings.agendaStep)
  if (start && !times.includes(start)) times.push(start)
  times.sort()

  // categoría: solo se pregunta si cursa dos o más a la vez (o si no tiene ningún curso)
  const courses = activeCourses(student)
  const askCategory = courses.length >= 2 || (!!student && !catNum)
  const categoryChoices =
    courses.length >= 2 ? catalogs.categories.filter((c) => courses.some((x) => x.categoryId === c.id)) : catalogs.categories.filter((c) => c.active)
  const categoryName = catalogs.categories.find((c) => c.id === catNum)?.name
  const course = student?.courses.find((c) => c.categoryId === catNum)

  const noPhone = !!student && (!student.phone.trim() || !!validatePhone(student.phone, settings.countryCode))
  const instances = catalogs.exam_instances.filter((x) => x.active || String(x.id) === instanceId)
  const askInstance = isExam && instances.length > 0
  const instance = instances.find((x) => String(x.id) === instanceId)
  const valid =
    !!student && !!date && !!start && dur > 0 && !!catNum && (!askInstance || !!instance) && (repeating ? chosen.length > 0 : conflicts.length === 0)
  const remaining = course ? course.contracted - course.done : null
  const showVehicle = vehicleChoices.length > 1
  const vehicleName = catalogs.vehicles.find((v) => v.id === veh)?.name

  async function save(notify: boolean) {
    if (!student) return
    setSaving(true)
    try {
      const input = {
        id: draft?.id,
        kind,
        examMode: isExam ? (instance?.examMode ?? examMode) : null,
        examInstanceId: isExam ? (instance?.id ?? null) : null,
        studentCi: student.ci,
        date,
        start,
        duration: dur,
        categoryId: catNum,
        instructorId: instr,
        vehicleId: veh,
        classTypeId: isExam || typeId === NONE ? null : Number(typeId),
        notes
      }
      if (repeating) {
        const list = await api.appointmentSaveSeries({ ...input, date: chosen[0] }, chosen)
        toast.success(list.length === 1 ? 'Clase agendada' : `Se agendaron ${list.length} clases`)
        onOpenChange(false)
        onSaved(list[0], notify, list)
        return
      }
      const a = await api.appointmentSave(input)
      toast.success(editing ? 'Turno actualizado' : isExam ? 'Prueba agendada' : 'Clase agendada')
      onOpenChange(false)
      onSaved(a, notify)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? (isExam ? 'Editar prueba' : 'Editar clase') : isExam ? 'Agendar prueba' : 'Agendar clase'}</DialogTitle>
          <DialogDescription>Los horarios ocupados del instructor o del vehículo aparecen marcados.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-6 gap-4">
          <Field
            label="Alumno"
            className={askCategory ? 'col-span-4' : 'col-span-6'}
            hint={
              student && !askCategory && categoryName
                ? `Categoría ${categoryName}${course ? ` · lleva ${course.done} de ${course.contracted} clases` : ''}${vehicleName && !showVehicle ? ` · ${vehicleName}` : ''}`
                : undefined
            }
          >
            <StudentPicker value={student} onChange={setStudent} autoFocus={!draft?.studentCi} />
          </Field>
          {askCategory && (
            <Field label="Categoría" className="col-span-2 animate-fade" hint={courses.length >= 2 ? 'Está cursando más de una' : undefined}>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue placeholder="Elegir" />
                </SelectTrigger>
                <SelectContent>
                  {categoryChoices.map((c) => {
                    const co = student?.courses.find((x) => x.categoryId === c.id)
                    return (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                        {co ? ` · ${co.done}/${co.contracted}` : ''}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </Field>
          )}

          {askInstance && (
            <Field
              label="Instancia"
              className="col-span-6"
              hint={
                <>
                  {instance?.examMode && `Rinde ${EXAM_MODE_LABELS[instance.examMode].toLowerCase()}. `}
                  {lastExam ?? (!instance && 'Qué prueba da, como se anota en la pizarra.')}
                </>
              }
            >
              <Select
                value={instanceId === NONE ? '' : instanceId}
                onValueChange={(v) => {
                  setInstanceId(v)
                  const m = instances.find((x) => String(x.id) === v)?.examMode
                  if (m) setExamMode(m)
                }}
              >
                <SelectTrigger className="w-full" aria-label="Instancia de la prueba">
                  <SelectValue placeholder="Elegir la instancia" />
                </SelectTrigger>
                <SelectContent>
                  {instances.map((x) => (
                    <SelectItem key={x.id} value={String(x.id)}>
                      <span className="flex items-center gap-2">
                        <span className="font-semibold">{x.name}</span>
                        {x.description && <span className="text-muted-foreground">{x.description}</span>}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {isExam && !askInstance && (
            <Field label="Prueba" className="col-span-6" hint="La primera vez es teórico y práctico; si ya rindió, solo práctico.">
              <ToggleGroup
                type="single"
                variant="outline"
                className="grid w-full grid-cols-2"
                value={examMode}
                onValueChange={(v) => v && setExamMode(v as ExamMode)}
                aria-label="Qué prueba rinde"
              >
                {(Object.keys(EXAM_MODE_LABELS) as ExamMode[]).map((m) => (
                  <ToggleGroupItem key={m} value={m} className={TOGGLE_ON_PRIMARY}>
                    {EXAM_MODE_LABELS[m]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
          )}

          <Field label="Fecha" htmlFor="ap-date" className="col-span-2">
            <DatePicker id="ap-date" value={date} onChange={setDate} />
          </Field>
          <Field label="Hora" className="col-span-2">
            <Select value={start} onValueChange={setStart}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {times.map((t) => {
                  const busy = !!probe({ start: t }).instructor
                  const out = !busy && !!date && !!awayFor(instr, t, date)
                  return (
                    <SelectItem key={t} value={t} disabled={(busy || out) && t !== start}>
                      {t}
                      {busy ? ' · ocupado' : out ? ' · no está' : ''}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Duración" className="col-span-2">
            <Select value={duration} onValueChange={setDuration}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[...new Set([...DURATIONS, dur])]
                  .sort((a, b) => a - b)
                  .map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {durationLabel(d)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={isExam ? 'Lo acompaña' : 'Instructor'} className="col-span-2">
            <Select value={instructorId} onValueChange={setInstructorId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {catalogs.instructors
                  .filter((i) => i.active || String(i.id) === instructorId)
                  .map((i) => {
                    const busy = !!start && !!probe({ instructorId: i.id }).instructor
                    const out = !busy && !!start && !!date && !!awayFor(i.id, start, date)
                    return (
                      <SelectItem key={i.id} value={String(i.id)} disabled={(busy || out) && String(i.id) !== instructorId}>
                        {i.name}
                        {busy ? ' · ocupado' : out ? ' · no está' : ''}
                      </SelectItem>
                    )
                  })}
                <SelectSeparator />
                <SelectItem value={NONE}>Sin asignar</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {showVehicle && (
            <Field label="Vehículo" className="col-span-2 animate-fade">
              <Select value={vehicleId} onValueChange={setVehicleId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {vehicleChoices.map((v) => {
                    const busy = !!start && !!probe({ vehicleId: v.id }).vehicle
                    return (
                      <SelectItem key={v.id} value={String(v.id)} disabled={busy && String(v.id) !== vehicleId}>
                        {v.name}
                        {busy ? ' · ocupado' : ''}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </Field>
          )}
          {!isExam && (
            <Field label="Tipo de clase" className="col-span-2">
              <Select value={typeId} onValueChange={setTypeId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {catalogs.class_types
                    .filter((c) => c.active || String(c.id) === typeId)
                    .map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  <SelectSeparator />
                  <SelectItem value={NONE}>Sin especificar</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          {canRepeat && (
            <Field label="Repetir" className="col-span-6">
              <div className="flex flex-wrap items-center gap-3">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={repeat ? 'weekly' : 'once'}
                  onValueChange={(v) => v && setRepeat(v === 'weekly')}
                  aria-label="Si se repite"
                >
                  <ToggleGroupItem value="once" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                    Una vez
                  </ToggleGroupItem>
                  <ToggleGroupItem value="weekly" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                    Cada semana
                  </ToggleGroupItem>
                </ToggleGroup>
                {repeat && (
                  <>
                    <ToggleGroup
                      type="multiple"
                      variant="outline"
                      className="animate-fade"
                      value={repeatDays.map(String)}
                      onValueChange={(v) => setRepeatDays(v.map(Number))}
                      aria-label="Qué días de la semana"
                    >
                      {WEEKDAYS_SHORT.map((d, i) => (
                        <ToggleGroupItem key={d} value={String(i)} disabled={!!date && i === weekdayIndex(date)} className={cn('w-10 disabled:opacity-100', TOGGLE_ON_PRIMARY)}>
                          {d}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                    <Select value={weeks} onValueChange={setWeeks}>
                      <SelectTrigger className="w-44 animate-fade" aria-label="Durante cuántas semanas">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEK_COUNTS.map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            durante {n} semanas
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </>
                )}
              </div>
            </Field>
          )}
          {repeating && series.length > 0 && (
            <div className="col-span-6 flex animate-fade flex-col gap-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-wrap gap-1.5">
                {series.map((s) => (
                  <button
                    key={s.date}
                    type="button"
                    disabled={!!s.conflict}
                    onClick={() => toggleSkip(s.date)}
                    aria-pressed={s.included}
                    title={s.conflict ?? s.warn ?? (s.included ? 'Tocá para sacar esta fecha' : 'Tocá para volver a agregarla')}
                    className={cn(
                      'h-7 rounded-md border px-2 text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      s.conflict
                        ? 'cursor-not-allowed border-destructive/40 text-destructive line-through'
                        : s.included
                          ? cn('border-primary bg-primary text-primary-foreground hover:bg-primary/90', s.warn && 'border-warning ring-1 ring-warning')
                          : 'bg-background text-muted-foreground line-through hover:text-foreground'
                    )}
                  >
                    {shortDay(s.date)}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-0.5 text-xs">
                <span className="text-muted-foreground">
                  {chosen.length === 1 ? 'Se va a agendar 1 clase' : `Se van a agendar ${chosen.length} clases`}
                  {start ? ` a las ${start}` : ''}. Tocá una fecha para sacarla.
                </span>
                {series
                  .filter((s) => s.conflict)
                  .map((s) => (
                    <span key={s.date} className="text-destructive">
                      {shortDay(s.date)}: {s.conflict} No se agenda.
                    </span>
                  ))}
                {series
                  .filter((s) => s.included && s.warn)
                  .map((s) => (
                    <span key={s.date} className="text-warning">
                      {shortDay(s.date)}: {s.warn}
                    </span>
                  ))}
                {remaining !== null && chosen.length > remaining && (
                  <span className="text-warning">
                    {remaining <= 0 ? 'Ya usó todas las clases contratadas' : `Le quedan ${remaining} ${remaining === 1 ? 'clase contratada' : 'clases contratadas'}`} de esta
                    categoría: se pueden agendar igual.
                  </span>
                )}
              </div>
            </div>
          )}
          <Field label="Notas (opcional)" className="col-span-6" hint="Se incluyen en el mensaje de confirmación">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isExam ? 'Ej.: presentarse 15 minutos antes, con la cédula' : 'Ej.: traer los lentes'}
            />
          </Field>
        </div>

        {!repeating && conflicts.length > 0 && (
          <Alert variant="destructive" className="animate-fade">
            <CircleAlertIcon />
            <AlertTitle>Ese horario no está libre</AlertTitle>
            <AlertDescription>
              {conflicts.map((c) => (
                <p key={c}>{c}</p>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {!repeating && (hoursWarning || permitWarning) && (
          <Alert variant="warning" className="animate-fade">
            <AlertTriangleIcon />
            <AlertTitle>Se puede agendar igual</AlertTitle>
            <AlertDescription>
              {permitWarning && <p>{permitWarning}</p>}
              {hoursWarning && <p>{hoursWarning}</p>}
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter className="items-center">
          {start && <span className="mr-auto text-sm text-muted-foreground">{`De ${start} a ${endTime(start, dur)}`}</span>}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" variant={noPhone ? 'default' : 'outline'} disabled={!valid || saving} onClick={() => save(false)}>
            Guardar
          </Button>
          {!noPhone && (
            <Button type="button" disabled={!valid || saving} onClick={() => save(true)}>
              <MessageCircleIcon /> Guardar y avisar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
