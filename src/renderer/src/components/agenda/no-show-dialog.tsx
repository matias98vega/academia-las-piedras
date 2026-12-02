import * as React from 'react'
import { toast } from 'sonner'
import type { Appointment } from '@shared/types'
import { longDayLabel } from '@shared/agenda'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useSticky } from '@/hooks/use-sticky'
import { notifyWithUndo } from '@/lib/undo'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * "No vino": marca la falta y pregunta si descuenta la clase (cuenta como una de las contratadas).
 * Lo que viene marcado de entrada se elige en Configuración → Agenda y horarios.
 */
export function NoShowDialog({ appointment, onOpenChange, onSaved }: { appointment: Appointment | null; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const { settings } = useApp()
  const a = useSticky(appointment)
  const [charge, setCharge] = React.useState(settings.noShowChargesClass)
  const [busy, setBusy] = React.useState(false)
  // las pruebas no consumen clases, y sin categoría no se sabe de qué curso descontar
  const canCharge = !!a && a.kind === 'class' && a.categoryId !== null

  React.useEffect(() => {
    if (appointment) setCharge(settings.noShowChargesClass)
  }, [appointment, settings.noShowChargesClass])

  async function save() {
    if (!a) return
    setBusy(true)
    try {
      await api.appointmentMarkNoShow(a.id, canCharge && charge)
      notifyWithUndo(canCharge && charge ? 'Falta registrada · se descontó la clase' : 'Falta registrada')
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!appointment} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>¿{a.studentName.split(' ')[0]} no vino?</DialogTitle>
              <DialogDescription>
                {a.kind === 'exam' ? 'Prueba' : 'Clase'} del {longDayLabel(a.date).toLowerCase()} a las {a.start}. Queda registrado como falta en su ficha.
              </DialogDescription>
            </DialogHeader>
            {canCharge ? (
              <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <Switch checked={charge} onCheckedChange={setCharge} className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  Descontar la clase
                  <span className="text-xs text-muted-foreground">
                    {charge ? 'Cuenta como una de las clases contratadas, como si la hubiera tomado.' : 'No se descuenta: le siguen quedando las mismas clases.'}
                  </span>
                </span>
              </label>
            ) : (
              <p className="text-sm text-muted-foreground">
                {a.kind === 'exam' ? 'Las pruebas no descuentan clases.' : 'El turno no tiene categoría, así que no se descuenta ninguna clase.'}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Volver
              </Button>
              <Button onClick={save} disabled={busy}>
                Marcar que no vino
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
