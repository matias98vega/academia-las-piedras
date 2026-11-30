import * as React from 'react'
import { toast } from 'sonner'
import type { WorkDay } from '@shared/types'
import { WEEKDAYS, toMinutes } from '@shared/agenda'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// ---------------- Agenda ----------------

export function AgendaSettings() {
  const { settings, saveSettings } = useApp()
  const [hours, setHours] = React.useState<WorkDay[]>(settings.workingHours)
  const [duration, setDuration] = React.useState(String(settings.defaultDuration))
  const [step, setStep] = React.useState(String(settings.agendaStep))
  const [noShowCharge, setNoShowCharge] = React.useState(settings.noShowChargesClass)
  React.useEffect(() => {
    setHours(settings.workingHours)
    setDuration(String(settings.defaultDuration))
    setStep(String(settings.agendaStep))
    setNoShowCharge(settings.noShowChargesClass)
  }, [settings])

  const setDay = (i: number, patch: Partial<WorkDay>) => setHours((h) => h.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  const badDay = hours.findIndex((d) => d.open && toMinutes(d.start) >= toMinutes(d.end))

  async function save() {
    if (badDay >= 0) return toast.error(`Revisá el horario del ${WEEKDAYS[badDay]}: la apertura tiene que ser antes del cierre.`)
    await saveSettings({ workingHours: hours, defaultDuration: Number(duration), agendaStep: Number(step), noShowChargesClass: noShowCharge })
    toast.success('Horarios guardados')
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Horario de la academia</CardTitle>
          <CardDescription>Define qué horas se muestran en la agenda. Se puede agendar fuera de horario, pero la app avisa.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col">
          {hours.map((d, i) => (
            <div key={i} className="flex items-center gap-4 border-b py-2.5 last:border-0">
              <span className="w-24 text-sm capitalize">{WEEKDAYS[i]}</span>
              <label className="flex w-32 items-center gap-2 text-sm text-muted-foreground">
                <Switch checked={d.open} onCheckedChange={(v) => setDay(i, { open: v })} />
                {d.open ? 'Abierto' : 'Cerrado'}
              </label>
              <div className={cn('flex items-center gap-2 transition-opacity', !d.open && 'pointer-events-none opacity-40')}>
                <Input type="time" className="w-32" value={d.start} onChange={(e) => setDay(i, { start: e.target.value })} aria-label={`Apertura ${WEEKDAYS[i]}`} />
                <span className="text-sm text-muted-foreground">a</span>
                <Input type="time" className="w-32" value={d.end} onChange={(e) => setDay(i, { end: e.target.value })} aria-label={`Cierre ${WEEKDAYS[i]}`} />
              </div>
              {badDay === i && <span className="animate-fade text-xs text-destructive">La apertura tiene que ser antes del cierre</span>}
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Turnos</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Duración habitual de una clase">
            <Select value={duration} onValueChange={setDuration}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[30, 45, 60, 90, 120].map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {m < 60 ? `${m} minutos` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} ${m === 60 ? 'hora' : 'horas'}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Horarios disponibles cada" hint="Ej.: cada 30 minutos permite agendar 9:00, 9:30, 10:00…">
            <Select value={step} onValueChange={setStep}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[15, 30, 60].map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {m === 60 ? '1 hora' : `${m} minutos`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Cuando un alumno no viene"
            className="col-span-2"
            hint="Es lo que viene marcado al registrar una falta; en cada caso se puede cambiar. Las pruebas nunca descuentan clases."
          >
            <label className="flex h-9 items-center gap-3 text-sm">
              <Switch checked={noShowCharge} onCheckedChange={setNoShowCharge} />
              {noShowCharge ? 'Se descuenta la clase (cuenta como una de las contratadas)' : 'No se descuenta la clase'}
            </label>
          </Field>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button onClick={save}>Guardar cambios</Button>
      </div>
    </div>
  )
}

