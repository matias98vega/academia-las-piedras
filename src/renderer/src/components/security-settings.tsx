import * as React from 'react'
import { toast } from 'sonner'
import { KeyRoundIcon } from 'lucide-react'
import { PIN_AREA_INFO } from '@shared/types'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PinInput, PinPad, PinWaitText, usePin, useVisiblePinAreas } from '@/components/pin'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const RELOCK_OPTIONS = [
  { value: 1, label: '1 minuto sin usar la app' },
  { value: 5, label: '5 minutos sin usar la app' },
  { value: 15, label: '15 minutos sin usar la app' },
  { value: 30, label: '30 minutos sin usar la app' },
  { value: 0, label: 'Recién al cerrar la app' }
]

type PinDialogMode = 'enable' | 'change' | 'disable'

/** Configuración → Seguridad: el PIN, si se pide al abrir y en qué partes. */
export function SecuritySection() {
  const { settings, saveSettings } = useApp()
  const pin = usePin()
  const areas = useVisiblePinAreas()
  const [dialog, setDialog] = React.useState<PinDialogMode | null>(null)
  // con el PIN activado, estas opciones se cambian solo después de ingresarlo
  const needsPin = settings.pinEnabled && pin.locked

  const save = async (patch: Parameters<typeof saveSettings>[0], ok?: string) => {
    try {
      await saveSettings(patch)
      if (ok) toast.success(ok)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Seguridad</CardTitle>
          <CardDescription>
            Un PIN de 4 números para que nadie más entre a las partes que elijas, por ejemplo si la computadora queda sola en la recepción. Una vez puesto, todo queda abierto
            hasta que pase un rato sin usar la app o se toque el candado de arriba.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col">
          <label className="flex items-center gap-4 py-2">
            <Switch checked={settings.pinEnabled} onCheckedChange={(v) => setDialog(v ? 'enable' : 'disable')} />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Activar uso de PIN</span>
              <span className="text-sm text-muted-foreground">{settings.pinEnabled ? 'Activado.' : 'Apagado: la app no pide ningún PIN.'}</span>
            </span>
            {settings.pinEnabled && !needsPin && (
              <Button variant="outline" size="sm" className="ml-auto" onClick={() => setDialog('change')}>
                <KeyRoundIcon /> Cambiar el PIN…
              </Button>
            )}
          </label>
        </CardContent>
      </Card>

      {needsPin ? (
        <Card>
          <CardHeader>
            <CardTitle>Ingresá el PIN para cambiar estas opciones</CardTitle>
          </CardHeader>
          <CardContent>
            <PinPad onUnlocked={pin.unlock} />
          </CardContent>
        </Card>
      ) : (
        <Card className={settings.pinEnabled ? undefined : 'opacity-70'}>
          <CardHeader>
            <CardTitle>Cuándo se pide</CardTitle>
            <CardDescription>{settings.pinEnabled ? 'Se aplica en el momento.' : 'Se puede dejar elegido ahora; se aplica cuando actives el PIN.'}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col">
            <label className="flex items-center gap-4 border-b py-3.5">
              <Switch checked={settings.pinOnOpen} onCheckedChange={(v) => void save({ pinOnOpen: v })} />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Al abrir la app</span>
                <span className="text-sm text-muted-foreground">No se ve nada hasta ingresarlo.</span>
              </span>
            </label>
            <p className="pt-4 pb-1 text-sm font-medium">Para entrar a</p>
            {areas.map((a) => (
              <label key={a} className="flex items-center gap-4 border-b py-3 last:border-0">
                <Switch checked={settings.pinAreas[a] !== false} onCheckedChange={(v) => void save({ pinAreas: { ...settings.pinAreas, [a]: v } })} />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{PIN_AREA_INFO[a].name}</span>
                  <span className="text-sm text-muted-foreground">{PIN_AREA_INFO[a].description}</span>
                </span>
              </label>
            ))}
            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Volver a pedirlo después de</span>
                <span className="text-sm text-muted-foreground">Con “Al abrir la app”, se pide una sola vez al abrirla; esto es para las partes de arriba.</span>
              </span>
              <Select value={String(settings.pinRelockMinutes)} onValueChange={(v) => void save({ pinRelockMinutes: Number(v) })}>
                <SelectTrigger className="w-60 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RELOCK_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={String(o.value)}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="pt-4 text-sm text-muted-foreground">
              Si se olvidan el PIN, en la pantalla donde se pide está “Me olvidé el PIN”: se quita con el código de activación de la licencia (necesita internet).
            </p>
          </CardContent>
        </Card>
      )}

      <PinSetupDialog mode={dialog} onClose={() => setDialog(null)} />
    </div>
  )
}

/** Poner el PIN (dos veces), cambiarlo (el actual y el nuevo dos veces) o apagarlo (el actual). */
function PinSetupDialog({ mode, onClose }: { mode: PinDialogMode | null; onClose: () => void }) {
  const { applySettings } = useApp()
  const pin = usePin()
  const steps = mode === 'enable' ? (['new', 'repeat'] as const) : mode === 'change' ? (['current', 'new', 'repeat'] as const) : (['current'] as const)
  const [step, setStep] = React.useState(0)
  const [values, setValues] = React.useState({ current: '', new: '', repeat: '' })
  const [errors, setErrors] = React.useState(0)
  const [message, setMessage] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!mode) return
    setStep(0)
    setValues({ current: '', new: '', repeat: '' })
    setMessage('')
  }, [mode])

  const kind = steps[Math.min(step, steps.length - 1)]
  const fail = (msg: string, backTo: number, clear: Partial<typeof values>) => {
    setMessage(msg)
    setErrors((n) => n + 1)
    setStep(backTo)
    setValues((v) => ({ ...v, ...clear }))
  }

  const complete = async (value: string) => {
    const next = { ...values, [kind]: value }
    setValues(next)
    setMessage('')
    if (kind === 'current') {
      // se revisa antes de seguir (así un PIN equivocado no llega a pinSet / pinDisable como error)
      try {
        if (!(await pin.check(value))) return fail('El PIN no es correcto.', 0, { current: '' })
      } catch (e) {
        return fail(errorMessage(e), 0, { current: '' })
      }
      if (mode === 'change') return setStep(step + 1)
    }
    if (kind === 'new') return setStep(step + 1)
    if (kind === 'repeat' && value !== next.new) return fail('No coinciden. Elegí el PIN de nuevo.', (steps as readonly string[]).indexOf('new'), { new: '', repeat: '' })
    setBusy(true)
    try {
      if (mode === 'disable') {
        applySettings(await api.pinDisable(value))
        toast.success('PIN desactivado')
      } else {
        applySettings(await api.pinSet(next.new, mode === 'change' ? next.current : undefined))
        pin.unlock()
        toast.success(mode === 'enable' ? 'PIN activado' : 'PIN cambiado')
      }
      onClose()
    } catch (e) {
      fail(errorMessage(e), 0, { current: '', new: '', repeat: '' })
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'enable' ? 'Activar el PIN' : mode === 'change' ? 'Cambiar el PIN' : 'Desactivar el PIN'
  const prompt = { current: 'Ingresá el PIN actual.', new: 'Elegí un PIN de 4 números.', repeat: 'Escribilo de nuevo para confirmarlo.' }[kind]

  return (
    <Dialog open={!!mode} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{mode === 'enable' ? 'Anotalo en un lugar seguro: sin él, solo se quita con el código de activación de la licencia.' : prompt}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3 py-2">
          {mode === 'enable' && <p className="text-sm font-medium">{prompt}</p>}
          <PinInput key={`${kind}-${mode}`} value={values[kind]} onChange={(v) => setValues((s) => ({ ...s, [kind]: v }))} onComplete={complete} error={errors} disabled={busy || (kind === 'current' && pin.waitLeft > 0)} />
          <p className="min-h-5 text-sm text-destructive">{kind === 'current' && pin.waitLeft > 0 ? <PinWaitText seconds={pin.waitLeft} /> : message}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
