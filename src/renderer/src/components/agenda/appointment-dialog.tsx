import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, CircleAlertIcon, MessageCircleIcon } from 'lucide-react'
import type { Appointment, AppointmentInput, AppointmentKind, CatalogItem, ExamMode, StudentSummary } from '@shared/types'
import { EXAM_MODE_LABELS, nextExamMode } from '@shared/types'
import { conflictMessages, endTime, findConflicts, outsideHours, timeOptions, weekdayIndex } from '@shared/agenda'
import { validatePhone } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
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
  /** notify = el usuario eligió "Guardar y avisar por WhatsApp" */
  onSaved: (a: Appointment, notify: boolean) => void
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
  const [notes, setNotes] = React.useState('')
  const [sameDay, setSameDay] = React.useState<Appointment[]>([])
  const [saving, setSaving] = React.useState(false)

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
    setNotes(draft.notes ?? '')
    setCategoryId(draft.categoryId ? String(draft.categoryId) : NONE)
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
      if (isExam) setExamMode(nextExamMode(sameCat))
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

  const conflicts = start && date ? conflictMessages(probe({})) : []
  const permitsOn = useModuleEnabled('permits')
  const [permitWarning, setPermitWarning] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!open || !permitsOn || !student || categoryId === NONE || !date) return setPermitWarning(null)
    void api.permitWarning(student.ci, Number(categoryId), date).then(setPermitWarning)
  }, [open, permitsOn, student, categoryId, date])
  const hoursWarning = start && date ? outsideHours(settings.workingHours, date, start, dur) : null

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
  const valid = !!student && !!date && !!start && dur > 0 && !!catNum && conflicts.length === 0
  const showVehicle = vehicleChoices.length > 1
  const vehicleName = catalogs.vehicles.find((v) => v.id === veh)?.name

  async function save(notify: boolean) {
    if (!student) return
    setSaving(true)
    try {
      const a = await api.appointmentSave({
        id: draft?.id,
        kind,
        examMode: isExam ? examMode : null,
        studentCi: student.ci,
        date,
        start,
        duration: dur,
        categoryId: catNum,
        instructorId: instr,
        vehicleId: veh,
        classTypeId: isExam || typeId === NONE ? null : Number(typeId),
        notes
      })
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

          {isExam && (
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
                  return (
                    <SelectItem key={t} value={t} disabled={busy && t !== start}>
                      {t}
                      {busy ? ' · ocupado' : ''}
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
                    return (
                      <SelectItem key={i.id} value={String(i.id)} disabled={busy && String(i.id) !== instructorId}>
                        {i.name}
                        {busy ? ' · ocupado' : ''}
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
          <Field label="Notas (opcional)" className="col-span-6" hint="Se incluyen en el mensaje de confirmación">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isExam ? 'Ej.: presentarse 15 minutos antes, con la cédula' : 'Ej.: traer los lentes'}
            />
          </Field>
        </div>

        {conflicts.length > 0 && (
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
        {(hoursWarning || permitWarning) && (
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
