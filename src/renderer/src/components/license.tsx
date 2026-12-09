// Licencia por academia en la interfaz: pantalla de activación, avisos arriba del panel y la
// sección de Configuración. La lógica está en el main (src/main/license.ts) y las reglas en
// src/shared/license.ts.

import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, CreditCardIcon, KeyRoundIcon, RefreshCwIcon, UnplugIcon, WifiOffIcon } from 'lucide-react'
import type { LicenseView } from '@shared/license'
import { CODE_LENGTH } from '@shared/license'
import { TITLEBAR_HEIGHT } from '@shared/api'
import { formatDate } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirm } from '@/components/confirm'
import logo from '@/assets/logo.png'

const EMPTY: LicenseView = {
  state: 'disabled',
  blocked: false,
  offlineDaysLeft: null,
  academyName: null,
  plan: null,
  paidUntil: null,
  graceUntil: null,
  pendingDaysLeft: null,
  lastCheck: null,
  lastError: null
}

/** Estado de la licencia; se actualiza solo cuando el main avisa un cambio. */
export function useLicense(): { view: LicenseView; loaded: boolean } {
  const [view, setView] = React.useState<LicenseView>(EMPTY)
  const [loaded, setLoaded] = React.useState(false)
  React.useEffect(() => {
    void api.licenseStatus().then((v) => {
      setView(v)
      setLoaded(true)
    })
    return window.bridge.onLicenseStatus?.(setView)
  }, [])
  return { view, loaded }
}

/** "abcdefgh" → "ABCD-EFGH" mientras se escribe. */
function formatCodeInput(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
  return clean.match(/.{1,4}/g)?.join('-') ?? ''
}

function ActivationForm({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: (v: LicenseView) => void }) {
  const [code, setCode] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const complete = code.replace(/-/g, '').length === CODE_LENGTH

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!complete || busy) return
    setBusy(true)
    setError(null)
    try {
      const v = await api.licenseActivate(code)
      toast.success(v.academyName ? `Licencia activada para ${v.academyName}` : 'Licencia activada')
      onDone?.(v)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(formatCodeInput(e.target.value))}
          placeholder="ABCD-EFGH-JKMN"
          aria-label="Código de activación"
          autoFocus={autoFocus}
          spellCheck={false}
          className="font-mono tracking-wider uppercase"
        />
        <Button type="submit" disabled={!complete || busy}>
          {busy ? <RefreshCwIcon className="animate-spin" /> : <KeyRoundIcon />} Activar
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  )
}

/** Pantalla que ocupa toda la ventana (activación o bloqueo), con la zona para arrastrarla. */
function FullScreen({ title, description, children }: { title: string; description: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      {/* zona para arrastrar la ventana; a la derecha quedan los botones de Windows */}
      <div className="shrink-0 [-webkit-app-region:drag]" style={{ height: TITLEBAR_HEIGHT }} />
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md animate-enter">
          <CardHeader className="items-center text-center">
            <img src={logo} alt="" className="mx-auto mb-2 h-14 w-auto" />
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">{children}</CardContent>
        </Card>
      </div>
    </div>
  )
}

/** Instalación nueva sin datos: hay que activarla para empezar. */
export function ActivationScreen() {
  return (
    <FullScreen title="Activá la app" description="Ingresá el código de activación de tu academia. Se hace una sola vez en esta computadora y necesita internet.">
      <ActivationForm autoFocus />
    </FullScreen>
  )
}

/** Sacar una copia de los datos: se puede siempre, aunque la app esté bloqueada (los datos son de la academia). */
function ExportBackupLink() {
  const exportBackup = async () => {
    try {
      const file = await api.backupExport()
      if (file) toast.success('Respaldo guardado', { description: file })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  return (
    <div className="border-t pt-4 text-center text-xs text-muted-foreground">
      Tus datos siguen guardados en esta computadora.{' '}
      <button type="button" onClick={exportBackup} className="font-medium text-foreground underline-offset-4 hover:underline">
        Exportar un respaldo
      </button>
    </div>
  )
}

/** App bloqueada: abono vencido, sin verificar hace mucho, reloj atrasado o sin activar pasado el plazo. */
export function LockScreen({ view }: { view: LicenseView }) {
  const [busy, setBusy] = React.useState(false)
  const run = (fn: () => Promise<LicenseView | void>, after?: (v: LicenseView | void) => void) => async () => {
    setBusy(true)
    try {
      after?.(await fn())
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const verify = run(
    () => api.licenseRefresh(),
    (v) => {
      if (v && v.blocked) toast.error(v.lastError ?? 'Todavía figura igual. Si recién pagaste, esperá unos minutos y probá de nuevo.')
    }
  )
  const verifyButton = (primary = false) => (
    <Button variant={primary ? 'default' : 'outline'} onClick={verify} disabled={busy}>
      <RefreshCwIcon className={cn(busy && 'animate-spin')} /> {primary ? 'Verificar ahora' : 'Ya pagué: verificar'}
    </Button>
  )

  if (view.state === 'suspended') {
    return (
      <FullScreen
        title="El abono está vencido"
        description={`${view.academyName ? `La licencia de ${view.academyName}` : 'La licencia'} venció${view.paidUntil ? ` el ${formatDate(view.paidUntil)}` : ''} y pasaron los días de gracia. Para volver a usar la app, pagá el abono.`}
      >
        <div className="flex flex-col gap-2">
          <Button onClick={run(() => api.licensePay())} disabled={busy}>
            <CreditCardIcon /> Pagar el abono
          </Button>
          {verifyButton()}
        </div>
        <ExportBackupLink />
      </FullScreen>
    )
  }
  if (view.state === 'stale') {
    return (
      <FullScreen title="Conectate para verificar la licencia" description="Hace más de 30 días que la app no se conecta a internet para verificar la licencia. Conectate y tocá “Verificar ahora”.">
        {verifyButton(true)}
        {view.lastError && <p className="text-center text-sm text-muted-foreground">{view.lastError}</p>}
        <ExportBackupLink />
      </FullScreen>
    )
  }
  if (view.state === 'clock') {
    return (
      <FullScreen
        title="Revisá la fecha de la computadora"
        description="La fecha y hora de la computadora están atrasadas. Corregilas en Windows (Configuración → Hora e idioma → Ajustar la hora automáticamente) y tocá “Verificar ahora”."
      >
        {verifyButton(true)}
        <ExportBackupLink />
      </FullScreen>
    )
  }
  // sin activar y pasado el plazo
  return (
    <FullScreen title="Activá la licencia" description="Pasó el plazo para activar la licencia de la app. Ingresá el código de activación de tu academia para seguir usándola.">
      <ActivationForm autoFocus />
      <ExportBackupLink />
    </FullScreen>
  )
}

/** Muestra la pantalla de activación o de bloqueo en vez de la app cuando hace falta. */
export function LicenseGate({ children }: { children: React.ReactNode }) {
  const { view, loaded } = useLicense()
  if (!loaded) return null
  if (view.state === 'needs_activation') return <ActivationScreen />
  if (view.blocked) return <LockScreen view={view} />
  return <>{children}</>
}

/** Aviso arriba del panel antes de que la app se bloquee. */
export function LicenseBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { view } = useLicense()
  const pay = () => api.licensePay().catch((e) => toast.error(errorMessage(e)))
  if (view.blocked) return null

  let icon = <AlertTriangleIcon />
  let text: React.ReactNode = null
  let action: React.ReactNode = null
  let tone = 'warning'
  const days = (n: number) => (n === 1 ? '1 día' : `${n} días`)

  if (view.state === 'pending') {
    icon = <KeyRoundIcon />
    tone = view.pendingDaysLeft !== null && view.pendingDaysLeft <= 7 ? 'warning' : 'muted'
    text = `Activá la licencia de la app con el código de tu academia. Quedan ${days(view.pendingDaysLeft ?? 0)}; después la app se bloquea hasta activarla.`
    action = (
      <Button size="sm" variant="outline" onClick={onOpenSettings}>
        Activar
      </Button>
    )
  } else if (view.state === 'payment_issue') {
    tone = 'destructive'
    text = `No se pudo cobrar el abono. Pagalo${view.graceUntil ? ` antes del ${formatDate(view.graceUntil)}` : ''}; después la app se bloquea hasta que se pague.`
    action = (
      <Button size="sm" variant="outline" onClick={pay}>
        <CreditCardIcon /> Pagar el abono
      </Button>
    )
  } else if (view.offlineDaysLeft !== null && view.offlineDaysLeft <= 7 && view.state === 'active') {
    icon = <WifiOffIcon />
    text = `La app no se pudo conectar para verificar la licencia. Conectate a internet: en ${days(view.offlineDaysLeft)} se bloquea hasta verificarla.`
    action = (
      <Button size="sm" variant="outline" onClick={() => api.licenseRefresh().catch((e) => toast.error(errorMessage(e)))}>
        <RefreshCwIcon /> Probar ahora
      </Button>
    )
  } else {
    return null
  }

  return (
    <div
      role="status"
      className={cn(
        'flex shrink-0 animate-enter items-center gap-3 border-b px-4 py-2 text-sm [&>svg]:size-4 [&>svg]:shrink-0',
        tone === 'warning' && 'bg-warning/10 text-warning',
        tone === 'destructive' && 'bg-destructive/10 text-destructive',
        tone === 'muted' && 'bg-muted/50 text-muted-foreground'
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">{text}</span>
      {action}
    </div>
  )
}

const STATE_BADGE: Record<string, { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }> = {
  active: { label: 'Al día', variant: 'success' },
  payment_issue: { label: 'Falló el cobro', variant: 'warning' },
  suspended: { label: 'Suspendida', variant: 'destructive' },
  stale: { label: 'Sin renovar', variant: 'warning' },
  pending: { label: 'Sin activar', variant: 'secondary' }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${formatDate(iso.slice(0, 10))} ${d.toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit' })}`
}

/** Configuración → Licencia. */
export function LicenseSection() {
  const { view } = useLicense()
  const [confirm, confirmElement] = useConfirm()
  const [busy, setBusy] = React.useState(false)
  const run = (fn: () => Promise<unknown>, ok?: string) => async () => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast.success(ok)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (view.state === 'disabled') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Licencia</CardTitle>
          <CardDescription>Esta versión de la app no usa licencias.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (view.state === 'pending' || view.state === 'needs_activation') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Activar la licencia</CardTitle>
          <CardDescription>
            Ingresá el código de activación de tu academia. Se hace una sola vez en esta computadora y necesita internet. Tus datos no cambian.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActivationForm />
          {view.lastError && <p className="mt-3 text-sm text-muted-foreground">Último aviso del servidor: {view.lastError}</p>}
        </CardContent>
      </Card>
    )
  }

  const badge = STATE_BADGE[view.state]
  const release = async () => {
    const ok = await confirm({
      title: '¿Liberar esta computadora?',
      description: 'Sirve para pasar la licencia a otra computadora. Tus datos quedan acá, pero en esta computadora la app queda bloqueada hasta que la actives de nuevo.',
      action: 'Liberar',
      destructive: false
    })
    if (ok) await run(() => api.licenseRelease(), 'Computadora liberada')()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Licencia {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
        </CardTitle>
        <CardDescription>La app renueva la licencia sola cuando hay internet. Sin conexión sigue funcionando igual.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Academia</dt>
          <dd className="font-medium">{view.academyName}</dd>
          <dt className="text-muted-foreground">Plan</dt>
          <dd>{view.plan || '—'}</dd>
          <dt className="text-muted-foreground">Pagado hasta</dt>
          <dd>{view.paidUntil ? formatDate(view.paidUntil) : 'Sin vencimiento'}</dd>
          {view.state === 'payment_issue' && view.graceUntil && (
            <>
              <dt className="text-muted-foreground">Plazo para regularizar</dt>
              <dd>{formatDate(view.graceUntil)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Última verificación</dt>
          <dd>{formatDateTime(view.lastCheck)}</dd>
          {view.lastError && (
            <>
              <dt className="text-muted-foreground">Último aviso</dt>
              <dd className="text-muted-foreground">{view.lastError}</dd>
            </>
          )}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button onClick={run(() => api.licensePay())} disabled={busy}>
            <CreditCardIcon /> Pagar o cambiar la tarjeta
          </Button>
          <Button variant="outline" onClick={run(() => api.licenseRefresh(), 'Licencia verificada')} disabled={busy}>
            <RefreshCwIcon /> Verificar ahora
          </Button>
          <Button variant="outline" onClick={release} disabled={busy}>
            <UnplugIcon /> Liberar esta computadora
          </Button>
        </div>
      </CardContent>
      {confirmElement}
    </Card>
  )
}
