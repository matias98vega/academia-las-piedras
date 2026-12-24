// Licencia por academia en la interfaz: pantalla de activación, avisos arriba del panel y la
// sección de Configuración. La lógica está en el main (src/main/license.ts) y las reglas en
// src/shared/license.ts.

import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangleIcon, CheckIcon, CreditCardIcon, FlameIcon, KeyRoundIcon, RefreshCwIcon, UnplugIcon, WifiOffIcon } from 'lucide-react'
import type { LicenseStreak, LicenseView } from '@shared/license'
import { CODE_LENGTH, streakStep } from '@shared/license'
import { TITLEBAR_HEIGHT } from '@shared/api'
import { formatDate } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirm } from '@/components/confirm'
import { AcademyLogo } from '@/components/academy-logo'
import { RollingNumber } from '@/components/ui/rolling-number'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { LegalDocButtons, TermsCheckbox, TermsUpdateDialog, useLegalDoc } from '@/components/legal'

const EMPTY: LicenseView = {
  state: 'disabled',
  blocked: false,
  offlineDaysLeft: null,
  academyName: null,
  plan: null,
  paidUntil: null,
  graceUntil: null,
  lastCheck: null,
  lastError: null,
  streak: null,
  billing: null,
  payerEmail: null,
  termsVersion: null,
  termsAcceptedAt: null,
  modules: null,
  updates: { paused: false, channel: 'stable' },
  termsPending: false
}

const monthsLabel = (n: number) => (n === 1 ? '1 mes' : `${n} meses`)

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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * "Pagar el abono": con Mercado Pago, la primera vez pregunta el email de su cuenta de Mercado Pago
 * (Mercado Pago lo exige y rechaza el pago si no es el de quien paga); después ya aparece cargado
 * y se puede corregir. Devuelve la función para pagar y el cuadro, que hay que dibujar.
 */
export function usePayAction(view: LicenseView): { pay: () => void; dialog: React.ReactNode } {
  const [open, setOpen] = React.useState(false)
  const [email, setEmail] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const askEmail = view.billing === 'mercadopago' || view.billing === null

  const pay = () => {
    if (!askEmail) {
      // por transferencia o sin cargo: el servidor explica qué hacer
      api.licensePay().catch((e) => toast.error(errorMessage(e)))
      return
    }
    setEmail(view.payerEmail ?? '')
    setError(null)
    setOpen(true)
  }

  const valid = EMAIL.test(email.trim())
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.licensePay(email.trim())
      setOpen(false)
      toast.success('Se abrió Mercado Pago en el navegador', { description: 'Cuando termines, volvé a la app: el abono aparece al día en unos minutos.' })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const dialog = (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Pagar el abono con Mercado Pago</DialogTitle>
            <DialogDescription>
              Ingresá el email con el que entrás a Mercado Pago. Tiene que ser el de tu cuenta: si es otro, Mercado Pago rechaza el pago.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mp-email">Email de tu cuenta de Mercado Pago</Label>
            <Input id="mp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@ejemplo.com" autoFocus spellCheck={false} />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!valid || busy}>
              {busy ? <RefreshCwIcon className="animate-spin" /> : <CreditCardIcon />} Continuar a Mercado Pago
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
  return { pay, dialog }
}

function ActivationForm({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: (v: LicenseView) => void }) {
  const [code, setCode] = React.useState('')
  const [accepted, setAccepted] = React.useState(false)
  const legal = useLegalDoc()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const complete = code.replace(/-/g, '').length === CODE_LENGTH

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!complete || !accepted || busy) return
    setBusy(true)
    setError(null)
    try {
      const v = await api.licenseActivate(code, accepted)
      toast.success(v.academyName ? `Licencia activada para ${v.academyName}` : 'Licencia activada')
      onDone?.(v)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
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
          <Button type="submit" disabled={!complete || !accepted || busy}>
            {busy ? <RefreshCwIcon className="animate-spin" /> : <KeyRoundIcon />} Activar
          </Button>
        </div>
        <TermsCheckbox checked={accepted} onCheckedChange={setAccepted} open={legal.open} />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
      {legal.element}
    </>
  )
}

/** Pantalla que ocupa toda la ventana (activación o bloqueo), con la zona para arrastrarla. */
export function FullScreen({ title, description, children }: { title: string; description: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      {/* zona para arrastrar la ventana; a la derecha quedan los botones de Windows */}
      <div className="shrink-0 [-webkit-app-region:drag]" style={{ height: TITLEBAR_HEIGHT }} />
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md animate-enter">
          <CardHeader className="items-center text-center">
            <AcademyLogo className="mx-auto mb-2 size-14" />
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
export function ActivationScreen({ view }: { view: LicenseView }) {
  return (
    <FullScreen
      title="Activá la app"
      description="Ingresá el código de activación de tu academia. Se hace una sola vez en esta computadora y necesita internet. Si ya tenías datos, quedan como estaban."
    >
      <ActivationForm autoFocus />
      {view.lastError && <p className="text-center text-sm text-muted-foreground">{view.lastError}</p>}
      <ExportBackupLink />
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
  const payAction = usePayAction(view)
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
        description={`${view.academyName ? `La licencia de ${view.academyName}` : 'La licencia'} venció${view.paidUntil ? ` el ${formatDate(view.paidUntil)}` : ''} y pasaron los días de gracia. Para volver a usar la app, pagá el abono.${view.streak ? ' La racha de descuento empieza de nuevo.' : ''}`}
      >
        <div className="flex flex-col gap-2">
          <Button onClick={payAction.pay} disabled={busy}>
            <CreditCardIcon /> Pagar el abono
          </Button>
          {verifyButton()}
        </div>
        <ExportBackupLink />
        {payAction.dialog}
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
  return <ActivationScreen view={view} />
}

/** Muestra la pantalla de activación o de bloqueo en vez de la app cuando hace falta. */
export function LicenseGate({ children }: { children: React.ReactNode }) {
  const { view, loaded } = useLicense()
  if (!loaded) return null
  if (view.state === 'needs_activation') return <ActivationScreen view={view} />
  if (view.blocked) return <LockScreen view={view} />
  return (
    <>
      {children}
      <TermsUpdateDialog view={view} />
    </>
  )
}

/** Aviso arriba del panel antes de que la app se bloquee. */
export function LicenseBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { view } = useLicense()
  const { pay, dialog } = usePayAction(view)
  if (view.blocked) return null

  let icon = <AlertTriangleIcon />
  let text: React.ReactNode = null
  let action: React.ReactNode = null
  let tone = 'warning'
  const days = (n: number) => (n === 1 ? '1 día' : `${n} días`)

  if (view.state === 'payment_issue') {
    tone = 'destructive'
    const until = view.graceUntil ? ` antes del ${formatDate(view.graceUntil)}` : ''
    const streak = view.streak?.months ?? 0
    text =
      streak > 0
        ? `No se pudo cobrar el abono. Pagalo${until} para no perder tu racha de ${monthsLabel(streak)}${view.streak!.discount ? ` (y tu ${view.streak!.discount} % de descuento)` : ''}; después la app se bloquea hasta que se pague.`
        : `No se pudo cobrar el abono. Pagalo${until}; después la app se bloquea hasta que se pague.`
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
      {dialog}
    </div>
  )
}

const STATE_BADGE: Record<string, { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }> = {
  active: { label: 'Al día', variant: 'success' },
  payment_issue: { label: 'Falló el cobro', variant: 'warning' },
  suspended: { label: 'Suspendida', variant: 'destructive' },
  stale: { label: 'Sin renovar', variant: 'warning' }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${formatDate(iso.slice(0, 10))} ${d.toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit' })}`
}

/** La racha de suscripción: meses seguidos, lo que paga ahora y los escalones del descuento. */
export function StreakPanel({ streak }: { streak: LicenseStreak }) {
  const { next } = streakStep(streak)
  const tiers = [...streak.tiers].sort((a, b) => a.months - b.months)
  const money = (n: number) => formatMoney(n)
  // avance hacia el próximo escalón (desde el escalón actual)
  const fromMonths = tiers.filter((t) => t.months <= streak.months).at(-1)?.months ?? 0
  const progress = next ? Math.min(100, ((streak.months - fromMonths) / (next.months - fromMonths)) * 100) : 100

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <span className={cn('flex size-9 items-center justify-center rounded-full', streak.months > 0 ? 'bg-brand-orange/15 text-brand-orange' : 'bg-muted text-muted-foreground')}>
            <FlameIcon className="size-5" />
          </span>
          <div>
            <div className="text-xs text-muted-foreground">Racha de suscripción</div>
            <div className="text-lg leading-tight font-semibold">
              <RollingNumber value={streak.months} /> {streak.months === 1 ? 'mes seguido' : 'meses seguidos'}
            </div>
          </div>
        </div>
        <div className="ml-auto text-right">
          <div className="text-xs text-muted-foreground">Tu abono</div>
          <div className="text-lg leading-tight font-semibold">
            {money(streak.price)} <span className="text-sm font-normal text-muted-foreground">por mes</span>
          </div>
          {streak.discount > 0 && (
            <div className="text-xs text-muted-foreground">
              <span className="line-through">{money(streak.basePrice)}</span> · {streak.discount} % menos
            </div>
          )}
        </div>
      </div>

      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
        {tiers.map((t) => {
          const reached = streak.months >= t.months
          const current = t.discount === streak.discount
          const isNext = next?.months === t.months
          return (
            <li
              key={t.months}
              className={cn(
                'flex flex-col rounded-md border px-2 py-1.5 text-xs transition-colors',
                current ? 'border-brand-orange/60 bg-brand-orange/10' : reached ? 'bg-background' : 'border-dashed text-muted-foreground'
              )}
            >
              <span className="flex items-center gap-1 font-medium">
                {reached && <CheckIcon className="size-3 text-brand-orange" />}
                {t.months === 0 ? 'Al empezar' : monthsLabel(t.months)}
              </span>
              <span className={cn(current && 'font-semibold text-foreground')}>{money(t.price)}</span>
              <span className="text-muted-foreground">{t.discount ? `${t.discount} % menos` : 'Precio de lista'}</span>
              {isNext && (
                <span className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted" title={`${streak.months} de ${t.months} meses`}>
                  <span className="block h-full rounded-full bg-brand-orange transition-[width] duration-700" style={{ width: `${progress}%` }} />
                </span>
              )}
            </li>
          )
        })}
      </ol>

      <p className="text-xs text-muted-foreground">
        {next
          ? `Te ${next.months - streak.months === 1 ? 'falta 1 mes' : `faltan ${next.months - streak.months} meses`} para pagar ${money(next.price)} (${next.discount} % menos). `
          : 'Llegaste al descuento máximo. '}
        Cada mes pago suma a la racha. Se pierde si el abono queda vencido más allá de los días de gracia; si pagás dentro de la gracia, la conservás.
      </p>
    </div>
  )
}

/** Configuración → Licencia. */
export function LicenseSection() {
  const { view } = useLicense()
  const [confirm, confirmElement] = useConfirm()
  const payAction = usePayAction(view)
  const legal = useLegalDoc()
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

  if (view.state === 'needs_activation') {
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
          {view.billing && (
            <>
              <dt className="text-muted-foreground">Forma de pago</dt>
              <dd>
                {view.billing === 'mercadopago' ? (
                  <>
                    Mercado Pago{view.payerEmail && <span className="text-muted-foreground"> · {view.payerEmail}</span>}
                  </>
                ) : view.billing === 'manual' ? (
                  'Transferencia'
                ) : (
                  'Sin cargo'
                )}
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">Pagado hasta</dt>
          <dd>{view.paidUntil ? formatDate(view.paidUntil) : 'Sin vencimiento'}</dd>
          {view.state === 'payment_issue' && view.graceUntil && (
            <>
              <dt className="text-muted-foreground">Plazo para regularizar</dt>
              <dd>{formatDate(view.graceUntil)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Términos y privacidad</dt>
          <dd>{view.termsAcceptedAt && !view.termsPending ? `Aceptados el ${formatDate(view.termsAcceptedAt.slice(0, 10))}` : 'Falta aceptarlos'}</dd>
          <dt className="text-muted-foreground">Última verificación</dt>
          <dd>{formatDateTime(view.lastCheck)}</dd>
          {view.lastError && (
            <>
              <dt className="text-muted-foreground">Último aviso</dt>
              <dd className="text-muted-foreground">{view.lastError}</dd>
            </>
          )}
        </dl>
        {view.streak && view.state !== 'suspended' && <StreakPanel streak={view.streak} />}
        <div className="flex flex-wrap gap-2">
          {(view.billing === 'mercadopago' || view.billing === null) && (
            <Button onClick={payAction.pay} disabled={busy}>
              <CreditCardIcon /> {view.payerEmail ? 'Pagar o cambiar la tarjeta' : 'Pagar con Mercado Pago'}
            </Button>
          )}
          <Button variant="outline" onClick={run(() => api.licenseRefresh(), 'Licencia verificada')} disabled={busy}>
            <RefreshCwIcon /> Verificar ahora
          </Button>
          <Button variant="outline" onClick={release} disabled={busy}>
            <UnplugIcon /> Liberar esta computadora
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <LegalDocButtons open={legal.open} />
        </div>
      </CardContent>
      {confirmElement}
      {legal.element}
      {payAction.dialog}
    </Card>
  )
}
