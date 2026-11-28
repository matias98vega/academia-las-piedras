import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, MessageCircleIcon } from 'lucide-react'
import type { Appointment, AppointmentInput, StudentSummary } from '@shared/types'
import { conflictMessages, endTime, findConflicts, outsideHours, timeOptions, weekdayIndex } from '@shared/agenda'
import { validatePhone } from '@shared/format'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StudentPicker } from './student-picker'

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

/** Categoría sugerida: el curso con clases pendientes, si no la categoría principal del alumno. */
function suggestedCategory(s: StudentSummary | null): number | null {
  if (!s) return null
  const pending = s.courses.find((c) => c.categoryId && c.done < c.contracted)
  return pending?.categoryId || s.courses[0]?.categoryId || s.categoryId
}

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
  const [student, setStudent] = React.useState<StudentSummary | null>(null)
  const [date, setDate] = React.useState('')
  const [start, setStart] = React.useState('')
  const [duration, setDuration] = React.useState(String(settings.defaultDuration))
  const [categoryId, setCategoryId] = React.useState(NONE)
  const [instructorId, setInstructorId] = React.useState(NONE)
  const [vehicleId, setVehicleId] = React.useState(NONE)
  const [typeId, setTypeId] = React.useState(NONE)
  const [notes, setNotes] = React.useState('')
  const [sameDay, setSameDay] = React.useState<Appointment[]>([])
  const [saving, setSaving] = React.useState(false)

  // cargar el borrador al abrir
  React.useEffect(() => {
    if (!open || !draft) return
    setDate(draft.date ?? '')
    setStart(draft.start ?? '')
    setDuration(String(draft.duration ?? settings.defaultDuration))
    setInstructorId(draft.instructorId ? String(draft.instructorId) : String(catalogs.instructors.find((i) => i.active)?.id ?? NONE))
    setVehicleId(draft.vehicleId ? String(draft.vehicleId) : NONE)
    setTypeId(draft.classTypeId ? String(draft.classTypeId) : String(catalogs.class_types.find((c) => c.active)?.id ?? NONE))
    setNotes(draft.notes ?? '')
    setCategoryId(draft.categoryId ? String(draft.categoryId) : NONE)
    setStudent(null)
    if (draft.studentCi) {
      void findStudent(draft.studentCi).then((s) => {
        setStudent(s)
        if (!draft.categoryId) setCategoryId(String(suggestedCategory(s) ?? NONE))
      })
    }
  }, [open, draft, settings.defaultDuration, catalogs.instructors, catalogs.class_types])

  // turnos del día elegido, para ver choques
  React.useEffect(() => {
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setSameDay([])
    void api.appointmentsList({ from: date, to: date }).then(setSameDay)
  }, [open, date])

  const dur = Number(duration)
  const instr = instructorId === NONE ? null : Number(instructorId)
  const veh = vehicleId === NONE ? null : Number(vehicleId)
  const probe = (over: Partial<AppointmentInput>) =>
    findConflicts(sameDay, { id: draft?.id, date, start, duration: dur, instructorId: instr, vehicleId: veh, studentCi: student?.ci ?? '', ...over })

  const conflicts = start && date ? conflictMessages(probe({})) : []
  const hoursWarning = start && date ? outsideHours(settings.workingHours, date, start, dur) : null

  // horarios: los del día según el horario de la academia (o un rango amplio si ese día cierra)
  const day = date ? settings.workingHours[weekdayIndex(date)] : undefined
  const from = day?.open ? day.start : '07:00'
  const to = day?.open ? day.end : '21:00'
  const times = timeOptions(from, to, settings.agendaStep)
  if (start && !times.includes(start)) times.push(start)
  times.sort()

  const noPhone = !!student && (!student.phone.trim() || !!validatePhone(student.phone, settings.countryCode))
  const valid = !!student && !!date && !!start && dur > 0 && categoryId !== NONE && conflicts.length === 0

  // al elegir alumno, sugerir categoría y el vehículo que usó la última vez
  React.useEffect(() => {
    if (!student || editing) return
    if (categoryId === NONE) setCategoryId(String(suggestedCategory(student) ?? NONE))
    void api.appointmentsList({ from: '2000-01-01', to: '2999-12-31', studentCi: student.ci }).then((list) => {
      const last = list[list.length - 1]
      if (last?.vehicleId && vehicleId === NONE) setVehicleId(String(last.vehicleId))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student])

  async function save(notify: boolean) {
    if (!student) return
    setSaving(true)
    try {
      const a = await api.appointmentSave({
        id: draft?.id,
        studentCi: student.ci,
        date,
        start,
        duration: dur,
        categoryId: categoryId === NONE ? null : Number(categoryId),
        instructorId: instr,
        vehicleId: veh,
        classTypeId: typeId === NONE ? null : Number(typeId),
        notes
      })
      toast.success(editing ? 'Turno actualizado' : 'Turno agendado')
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
          <DialogTitle>{editing ? 'Editar turno' : 'Agendar clase'}</DialogTitle>
          <DialogDescription>Los horarios ocupados del instructor o del vehículo aparecen marcados.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-6 gap-4">
          <Field label="Alumno" className="col-span-4">
            <StudentPicker value={student} onChange={setStudent} autoFocus={!draft?.studentCi} />
          </Field>
          <Field label="Categoría" className="col-span-2">
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.categories
                  .filter((c) => c.active || String(c.id) === categoryId)
                  .map((c) => {
                    const course = student?.courses.find((x) => x.categoryId === c.id)
                    return (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                        {course ? ` · ${course.done}/${course.contracted}` : ''}
                      </SelectItem>
                    )
                  })}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Fecha" htmlFor="ap-date" className="col-span-2">
            <Input id="ap-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
                      {d < 60 ? `${d} min` : d % 60 ? `${Math.floor(d / 60)} h ${d % 60} min` : `${d / 60} h`}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Instructor" className="col-span-2">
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
          <Field label="Vehículo" className="col-span-2">
            <Select value={vehicleId} onValueChange={setVehicleId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {catalogs.vehicles
                  .filter((v) => v.active || String(v.id) === vehicleId)
                  .map((v) => {
                    const busy = !!start && !!probe({ vehicleId: v.id }).vehicle
                    return (
                      <SelectItem key={v.id} value={String(v.id)} disabled={busy && String(v.id) !== vehicleId}>
                        {v.name}
                        {busy ? ' · ocupado' : ''}
                      </SelectItem>
                    )
                  })}
                <SelectSeparator />
                <SelectItem value={NONE}>Sin vehículo</SelectItem>
              </SelectContent>
            </Select>
          </Field>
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
          <Field label="Notas (opcional)" className="col-span-6" hint="Se incluyen en el mensaje de confirmación">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: pasamos a buscarte por la puerta del liceo" />
          </Field>
        </div>

        {(conflicts.length > 0 || hoursWarning) && (
          <div className="flex animate-fade flex-col gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-warning">
            {conflicts.map((c) => (
              <span key={c} className="flex items-start gap-2">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" /> {c}
              </span>
            ))}
            {hoursWarning && (
              <span className="flex items-start gap-2">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" /> {hoursWarning} Se puede agendar igual.
              </span>
            )}
          </div>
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
