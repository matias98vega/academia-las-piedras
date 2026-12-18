import * as React from 'react'
import { toast } from 'sonner'
import { LockIcon, LockOpenIcon } from 'lucide-react'
import { PIN_AREA_INFO, type PinArea } from '@shared/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { FullScreen } from '@/components/license'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

// PIN de 4 números (Configuración → Seguridad). Con el PIN puesto una vez, todo queda abierto hasta
// que pasan `pinRelockMinutes` sin tocar la app (0 = hasta cerrarla) o se toca el candado de arriba.

interface PinContextValue {
  /** El PIN está activado y todavía no se ingresó (o se volvió a bloquear). */
  locked: boolean
  /** La app se abrió con "pedirlo al abrir" y todavía no se ingresó. */
  appLocked: boolean
  /** Ya se ingresó el PIN (o se acaba de poner). */
  unlock: () => void
  lock: () => void
  /** Abre el cuadro para ingresar el PIN. */
  requestUnlock: () => void
  /** Segundos que faltan para poder volver a probar (después de 5 errores); 0 = se puede. */
  waitLeft: number
  /** Revisa el PIN; si hay que esperar, lo anota para todos los lugares donde se pide. */
  check: (pin: string) => Promise<boolean>
}

const PinContext = React.createContext<PinContextValue | null>(null)

export function usePin(): PinContextValue {
  const ctx = React.useContext(PinContext)
  if (!ctx) throw new Error('usePin fuera de PinProvider')
  return ctx
}

/** Si esa parte de la app pide el PIN ahora. */
export function usePinLocked(area: PinArea | null | undefined): boolean {
  const { settings } = useApp()
  const { locked } = usePin()
  return !!area && locked && settings.pinAreas[area] !== false
}

export function PinProvider({ children }: { children: React.ReactNode }) {
  const { settings, ready } = useApp()
  const [unlocked, setUnlocked] = React.useState(false)
  const [openDone, setOpenDone] = React.useState(false)
  const [asking, setAsking] = React.useState(false)
  const lastUse = React.useRef(Date.now())
  const enabled = settings.pinEnabled
  // espera después de 5 errores: la cuenta regresiva se comparte entre todas las pantallas que piden el PIN
  const [waitUntil, setWaitUntil] = React.useState(0)
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    if (waitUntil <= Date.now()) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= waitUntil) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [waitUntil])
  const waitLeft = Math.max(0, Math.ceil((waitUntil - now) / 1000))
  const check = React.useCallback(async (pin: string) => {
    const res = await api.pinCheck(pin)
    if (res.waitSeconds > 0) {
      setWaitUntil(Date.now() + res.waitSeconds * 1000)
      setNow(Date.now())
    }
    return res.ok
  }, [])

  // volver a bloquear después de un rato sin tocar la app
  React.useEffect(() => {
    if (!enabled || !unlocked || settings.pinRelockMinutes <= 0) return
    const touch = () => (lastUse.current = Date.now())
    touch()
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const timer = window.setInterval(() => {
      if (Date.now() - lastUse.current >= settings.pinRelockMinutes * 60_000) setUnlocked(false)
    }, 5_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch))
      window.clearInterval(timer)
    }
  }, [enabled, unlocked, settings.pinRelockMinutes])

  const value = React.useMemo<PinContextValue>(
    () => ({
      locked: enabled && !unlocked,
      appLocked: ready && enabled && settings.pinOnOpen && !openDone,
      unlock: () => {
        setUnlocked(true)
        setOpenDone(true)
      },
      lock: () => setUnlocked(false),
      requestUnlock: () => setAsking(true),
      waitLeft,
      check
    }),
    [enabled, unlocked, ready, settings.pinOnOpen, openDone, waitLeft, check]
  )

  return (
    <PinContext.Provider value={value}>
      {children}
      <Dialog open={asking && value.locked} onOpenChange={setAsking}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Ingresá el PIN</DialogTitle>
            <DialogDescription>Los 4 números que eligieron en Configuración → Seguridad.</DialogDescription>
          </DialogHeader>
          <PinPad
            onUnlocked={() => {
              value.unlock()
              setAsking(false)
            }}
          />
        </DialogContent>
      </Dialog>
    </PinContext.Provider>
  )
}

/** Cuatro casilleros para el PIN; los números se escriben con el teclado (se ven como puntos). */
export function PinInput({
  value,
  onChange,
  onComplete,
  error,
  disabled,
  autoFocus = true
}: {
  value: string
  onChange: (v: string) => void
  onComplete?: (v: string) => void
  /** Cambia (por ejemplo, un contador) cada vez que hay que sacudir los casilleros. */
  error?: number
  disabled?: boolean
  autoFocus?: boolean
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  const [focused, setFocused] = React.useState(false)
  React.useEffect(() => {
    if (!disabled && autoFocus) ref.current?.focus()
  }, [disabled, autoFocus])
  return (
    <div key={error} className={cn('relative mx-auto flex w-fit gap-3', error && 'animate-shake')} onClick={() => ref.current?.focus()}>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={cn(
            'flex size-12 items-center justify-center rounded-lg border bg-background shadow-xs transition-[border-color,box-shadow] dark:bg-input/30',
            focused && i === Math.min(value.length, 3) && 'border-ring ring-[3px] ring-ring/50',
            disabled && 'opacity-50'
          )}
        >
          {value[i] && <span className="size-3 animate-fade rounded-full bg-foreground" />}
        </div>
      ))}
      <input
        ref={ref}
        value={value}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="off"
        aria-label="PIN de 4 números"
        className="absolute inset-0 cursor-default opacity-0"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 4)
          onChange(v)
          if (v.length === 4) onComplete?.(v)
        }}
      />
    </div>
  )
}

/** Pide el PIN y lo revisa. Abajo, "Me olvidé el PIN": se quita con el código de activación de la licencia. */
export function PinPad({ onUnlocked }: { onUnlocked: () => void }) {
  const { applySettings } = useApp()
  const { check: checkPin, waitLeft } = usePin()
  const [pin, setPin] = React.useState('')
  const [errors, setErrors] = React.useState(0)
  const [message, setMessage] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [forgot, setForgot] = React.useState(false)
  const [code, setCode] = React.useState('')

  const check = async (value: string) => {
    setBusy(true)
    try {
      if (await checkPin(value)) return onUnlocked()
      setMessage('El PIN no es correcto.')
    } catch (e) {
      setMessage(errorMessage(e))
    } finally {
      setBusy(false)
    }
    setErrors((n) => n + 1)
    setPin('')
  }

  const reset = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      applySettings(await api.pinReset(code))
      toast.success('Se quitó el PIN', { description: 'Para poner uno nuevo: Configuración → Seguridad.' })
      onUnlocked()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (forgot) {
    return (
      <form onSubmit={reset} className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Ingresá el código de activación de la academia (el de la licencia, como ABCD-EFGH-JKMN). Se comprueba por internet y, si es el de esta academia, se quita el PIN.
        </p>
        <Input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKMN" className="text-center font-mono tracking-wider" />
        <div className="flex justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => setForgot(false)}>
            Volver
          </Button>
          <Button type="submit" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length < 12}>
            Quitar el PIN
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <PinInput value={pin} onChange={(v) => (setPin(v), setMessage(''))} onComplete={check} error={errors} disabled={busy || waitLeft > 0} />
      <p className={cn('min-h-5 text-center text-sm', message || waitLeft ? 'text-destructive' : 'text-muted-foreground')}>
        {waitLeft > 0 ? <PinWaitText seconds={waitLeft} /> : message || 'Escribí los 4 números.'}
      </p>
      <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => setForgot(true)}>
        Me olvidé el PIN
      </button>
    </div>
  )
}

/** "Demasiados intentos": cuánto falta para poder probar de nuevo. */
export function PinWaitText({ seconds }: { seconds: number }) {
  return (
    <>
      Demasiados intentos. Probá de nuevo en <span className="tabular-nums">{seconds}</span> {seconds === 1 ? 'segundo' : 'segundos'}.
    </>
  )
}

/** Una pantalla protegida: sin el PIN, en su lugar se pide. */
export function PinGate({ area, children }: { area: PinArea | null; children: React.ReactNode }) {
  const locked = usePinLocked(area)
  const { unlock } = usePin()
  if (!locked || !area) return children
  return (
    <div className="flex min-h-full items-center justify-center p-8">
      <Card className="w-full max-w-sm animate-enter">
        <CardHeader className="items-center text-center">
          <div className="mx-auto mb-1 flex size-11 items-center justify-center rounded-full bg-muted">
            <LockIcon className="size-5 text-muted-foreground" />
          </div>
          <CardTitle>{PIN_AREA_INFO[area].name}</CardTitle>
          <CardDescription>Esta parte está protegida. Ingresá el PIN para entrar.</CardDescription>
        </CardHeader>
        <CardContent>
          <PinPad onUnlocked={unlock} />
        </CardContent>
      </Card>
    </div>
  )
}

/** Una tarjeta de la ficha que es de una parte protegida (por ejemplo, Pagos). */
export function PinSection({ area, children }: { area: PinArea; children: React.ReactNode }) {
  const locked = usePinLocked(area)
  const { requestUnlock } = usePin()
  if (!locked) return children
  return (
    <Card className="gap-2">
      <CardContent className="flex items-center gap-3">
        <LockIcon className="size-4 text-muted-foreground" />
        <span className="flex-1 text-sm text-muted-foreground">{PIN_AREA_INFO[area].name}: protegido con PIN.</span>
        <Button size="sm" variant="outline" onClick={requestUnlock}>
          Desbloquear
        </Button>
      </CardContent>
    </Card>
  )
}

/** Con "pedirlo al abrir la app", hasta que se ingresa no se ve nada más. */
export function AppPinLock({ children }: { children: React.ReactNode }) {
  const { settings } = useApp()
  const { appLocked, unlock } = usePin()
  if (!appLocked) return children
  return (
    <FullScreen title={settings.academyName.trim() || 'Gestión de la Academia'} description="Ingresá el PIN para abrir la app.">
      <PinPad onUnlocked={unlock} />
    </FullScreen>
  )
}

/** Candado arriba, al lado del buscador: abierto, bloquea en el momento; cerrado, pide el PIN. */
export function PinLockButton() {
  const { settings } = useApp()
  const { locked, lock, requestUnlock } = usePin()
  const anyArea = Object.values(settings.pinAreas).some(Boolean)
  if (!settings.pinEnabled || !anyArea) return null
  return (
    <Hint label={locked ? 'Ingresar el PIN' : 'Bloquear ahora (vuelve a pedir el PIN)'}>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 text-muted-foreground [-webkit-app-region:no-drag]"
        onClick={() => {
          if (locked) return requestUnlock()
          lock()
          toast.success('Bloqueado', { description: 'Las partes protegidas vuelven a pedir el PIN.' })
        }}
      >
        {locked ? <LockIcon /> : <LockOpenIcon />}
      </Button>
    </Hint>
  )
}

/** El área de PIN de un módulo de la ficha (Agenda, Permisos, Pagos…). */
export function pinAreaForModule(id: string): PinArea | null {
  return id === 'agenda' || id === 'permits' || id === 'payments' || id === 'accounting' ? id : null
}

/** Las partes que se pueden proteger, sin las de módulos apagados. */
export function useVisiblePinAreas(): PinArea[] {
  const on = {
    agenda: useModuleEnabled('agenda'),
    permits: useModuleEnabled('permits'),
    payments: useModuleEnabled('payments'),
    accounting: useModuleEnabled('accounting'),
    sends: useModuleEnabled('sends'),
    stats: useModuleEnabled('stats')
  }
  return (Object.keys(PIN_AREA_INFO) as PinArea[]).filter((a) => {
    const m = PIN_AREA_INFO[a].module
    return !m || on[m]
  })
}
