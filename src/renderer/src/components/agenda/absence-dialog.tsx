import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, Trash2Icon } from 'lucide-react'
import type { Appointment, InstructorAbsence, InstructorAbsenceInput } from '@shared/types'
import { endTime, timeOptions, WEEKDAYS_SHORT, weekdayIndex } from '@shared/agenda'
import { formatDate, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { notifyDeleted } from '@/lib/undo'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export type AbsenceDraft = Partial<InstructorAbsence>

/** Motivos frecuentes: se tocan para completar el campo. */
const REASONS = ['Licencia', 'Vacaciones', 'Día libre', 'Trámite', 'Médico']

/**
 * Cargar o editar una ausencia de un instructor: por fechas (licencia, vacaciones) o todas las
 * semanas (no trabaja los sábados), todo el día o una franja. Si ya tiene clases agendadas en
 * ese tiempo, lo avisa antes de guardar (se puede guardar igual y después reasignarlas).
 */
export function AbsenceDialog({ draft, onOpenChange, onSaved }: { draft: AbsenceDraft | null; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const { settings, catalogs } = useApp()
  const open = !!draft
  const [instructorId, setInstructorId] = React.useState('')
  const [weekly, setWeekly] = React.useState(false)
  const [from, setFrom] = React.useState('')
  const [to, setTo] = React.useState('')
  const [weekdays, setWeekdays] = React.useState<number[]>([])
  const [allDay, setAllDay] = React.useState(true)
  const [start, setStart] = React.useState('')
  const [end, setEnd] = React.useState('')
  const [reason, setReason] = React.useState('')
  const [clashes, setClashes] = React.useState<Appointment[]>([])
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!draft) return
    const today = todayIso()
    setInstructorId(String(draft.instructorId ?? catalogs.instructors.find((i) => i.active)?.id ?? ''))
    setWeekly(!!draft.weekdays?.length)
    setFrom(draft.from ?? today)
    setTo(draft.to ?? (draft.weekdays?.length ? '' : (draft.from ?? today)))
    setWeekdays(draft.weekdays ?? [weekdayIndex(draft.from ?? today)])
    setAllDay(!draft.start)
    setStart(draft.start ?? '08:00')
    setEnd(draft.end ?? '12:00')
    setReason(draft.reason ?? '')
  }, [draft, catalogs.instructors])

  const input: InstructorAbsenceInput = {
    id: draft?.id,
    instructorId: Number(instructorId),
    from,
    to: weekly ? to || null : to || from,
    weekdays: weekly ? weekdays : null,
    start: allDay ? null : start,
    end: allDay ? null : end,
    reason
  }
  const datesError = !weekly && to && to < from ? 'Tiene que ser igual o posterior a "Desde".' : null
  const hoursError = !allDay && start >= end ? 'Tiene que ser después de la hora de inicio.' : null
  const valid = !!instructorId && !!from && !datesError && !hoursError && (!weekly || weekdays.length > 0)

  // clases que ya tiene en ese tiempo (se avisa, no se impide)
  const key = JSON.stringify(input)
  React.useEffect(() => {
    if (!open || !valid) return setClashes([])
    const t = setTimeout(() => void api.absenceClashes(input).then(setClashes), 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, valid])

  const times = timeOptions('06:00', '23:00', settings.agendaStep)
  const name = catalogs.instructors.find((i) => String(i.id) === instructorId)?.name ?? 'El instructor'

  async function remove() {
    if (!draft?.id) return
    try {
      await api.absenceDelete(draft.id)
      notifyDeleted(`Ausencia de ${name} eliminada`, onSaved)
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function save() {
    setSaving(true)
    try {
      await api.absenceSave(input)
      toast.success(draft?.id ? 'Ausencia actualizada' : `Listo: la agenda no va a ofrecer a ${name} en ese tiempo`)
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{draft?.id ? 'Editar ausencia' : 'Ausencia de un instructor'}</DialogTitle>
          <DialogDescription>Licencias, vacaciones o días libres: la agenda no ofrece esos horarios.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Instructor">
            <Select value={instructorId} onValueChange={setInstructorId}>
              <SelectTrigger>
                <SelectValue placeholder="Elegir" />
              </SelectTrigger>
              <SelectContent>
                {catalogs.instructors
                  .filter((i) => i.active || String(i.id) === instructorId)
                  .map((i) => (
                    <SelectItem key={i.id} value={String(i.id)}>
                      {i.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Cuándo">
            <ToggleGroup type="single" variant="outline" className="grid w-full grid-cols-2" value={weekly ? 'weekly' : 'dates'} onValueChange={(v) => v && setWeekly(v === 'weekly')}>
              <ToggleGroupItem value="dates" className={TOGGLE_ON_PRIMARY}>
                Por fechas
              </ToggleGroupItem>
              <ToggleGroupItem value="weekly" className={TOGGLE_ON_PRIMARY}>
                Cada semana
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>

          {weekly && (
            <Field label="Qué días" className="col-span-2 animate-fade">
              <ToggleGroup type="multiple" variant="outline" className="justify-start" value={weekdays.map(String)} onValueChange={(v) => setWeekdays(v.map(Number))}>
                {WEEKDAYS_SHORT.map((d, i) => (
                  <ToggleGroupItem key={d} value={String(i)} className={cn('w-11', TOGGLE_ON_PRIMARY)}>
                    {d}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
          )}
          <Field label={weekly ? 'Desde' : 'Desde el'} htmlFor="abs-from">
            <DatePicker id="abs-from" value={from} onChange={(v) => { setFrom(v); if (!weekly && (!to || to < v)) setTo(v) }} />
          </Field>
          <Field
            label={weekly ? 'Hasta (opcional)' : 'Hasta el'}
            htmlFor="abs-to"
            error={datesError}
            hint={
              weekly ? (
                to ? (
                  <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setTo('')}>
                    Quitar la fecha de fin
                  </button>
                ) : (
                  'Sin fecha: sigue hasta que la borres'
                )
              ) : undefined
            }
          >
            <DatePicker id="abs-to" value={to} onChange={setTo} placeholder={weekly ? 'Sin fin' : 'Elegir fecha'} />
          </Field>

          <Field label="Horario" className="col-span-2">
            <div className="flex flex-wrap items-center gap-3">
              <ToggleGroup type="single" variant="outline" value={allDay ? 'all' : 'some'} onValueChange={(v) => v && setAllDay(v === 'all')}>
                <ToggleGroupItem value="all" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                  Todo el día
                </ToggleGroupItem>
                <ToggleGroupItem value="some" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                  Unas horas
                </ToggleGroupItem>
              </ToggleGroup>
              {!allDay && (
                <div className="flex animate-fade items-center gap-2 text-sm">
                  de
                  <Select value={start} onValueChange={setStart}>
                    <SelectTrigger className="w-24" aria-label="Desde la hora">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {times.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  a
                  <Select value={end} onValueChange={setEnd}>
                    <SelectTrigger className="w-24" aria-label="Hasta la hora">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {[...times, '23:00'].map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {hoursError && <p className="text-xs text-destructive">{hoursError}</p>}
          </Field>

          <Field label="Motivo (opcional)" htmlFor="abs-reason" className="col-span-2">
            <Input id="abs-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Licencia, vacaciones, trámite…" maxLength={60} />
            <div className="flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn('rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-accent', reason === r && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90')}
                >
                  {r}
                </button>
              ))}
            </div>
          </Field>
        </div>

        {clashes.length > 0 && (
          <Alert variant="warning" className="animate-fade">
            <AlertTriangleIcon />
            <AlertTitle>
              {name} ya tiene {clashes.length === 1 ? '1 clase agendada' : `${clashes.length} clases agendadas`} en ese tiempo
            </AlertTitle>
            <AlertDescription>
              <ul className="list-inside list-disc">
                {clashes.slice(0, 6).map((a) => (
                  <li key={a.id}>
                    {formatDate(a.date, true)} de {a.start} a {endTime(a.start, a.duration)} · {a.studentName}
                  </li>
                ))}
                {clashes.length > 6 && <li>y {clashes.length - 6} más</li>}
              </ul>
              <p>Se puede guardar igual: esas clases quedan como están y conviene reasignarlas desde la Agenda.</p>
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {draft?.id && (
            <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={remove}>
              <Trash2Icon /> Eliminar
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!valid || saving} onClick={save}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
