import * as React from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarDaysIcon, DownloadIcon, MonitorIcon, MoonIcon, RefreshCwIcon, SendIcon, SettingsIcon, SunIcon, UsersIcon } from 'lucide-react'
import { nextOpenDay, toMinutes } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useUpdater } from '@/hooks/use-updater'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import logo from '@/assets/logo.png'

function NavItem({ to, icon: Icon, children, end, count }: { to: string; icon: React.ElementType; children: React.ReactNode; end?: boolean; count?: number }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
          isActive && 'bg-accent font-medium text-accent-foreground'
        )
      }
    >
      <Icon className="size-4" />
      {children}
      {!!count && (
        <Badge key={count} className="ml-auto animate-fade">
          {count}
        </Badge>
      )}
    </NavLink>
  )
}

function UpdateButton() {
  const status = useUpdater()
  if (status.state === 'available' || status.state === 'downloading')
    return (
      <div className="flex animate-fade flex-col gap-1.5 rounded-md border p-2.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <DownloadIcon className="size-3.5" /> Bajando una versión nueva… {status.state === 'downloading' ? `${status.percent}%` : ''}
        </span>
        <Progress value={status.state === 'downloading' ? status.percent : 0} />
      </div>
    )
  if (status.state === 'downloaded')
    return (
      <div className="flex animate-enter flex-col gap-1.5">
        <Button size="sm" className="w-full" onClick={() => api.updaterInstall().catch((e) => toast.error(errorMessage(e)))}>
          <RefreshCwIcon /> Reiniciar para actualizar
        </Button>
        <span className="px-1 text-center text-[11px] text-muted-foreground">v{status.version} lista · tarda unos segundos</span>
      </div>
    )
  return null
}

function ThemeMenu() {
  const { settings, saveSettings } = useApp()
  const Icon = settings.theme === 'dark' ? MoonIcon : settings.theme === 'light' ? SunIcon : MonitorIcon
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Tema">
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top">
        <DropdownMenuItem onSelect={() => saveSettings({ theme: 'light' })}>
          <SunIcon /> Claro
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => saveSettings({ theme: 'dark' })}>
          <MoonIcon /> Oscuro
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => saveSettings({ theme: 'system' })}>
          <MonitorIcon /> Según el sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Layout() {
  const { settings, dataVersion } = useApp()
  const location = useLocation()
  const [pending, setPending] = React.useState(0)
  const [reminders, setReminders] = React.useState(0)
  const [version, setVersion] = React.useState('')
  const mainRef = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  React.useEffect(() => {
    void api.pendingSends().then((p) => setPending(p.length))
    // recordatorios pendientes: los de hoy que todavía no empezaron y los del próximo día hábil
    const today = todayIso()
    const next = nextOpenDay(today, settings.workingHours)
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    void api.appointmentsList({ from: today, to: next }).then((l) =>
      setReminders(
        l.filter(
          (a) =>
            (a.date === today ? toMinutes(a.start) > nowMin : a.date === next) && a.status === 'scheduled' && !a.reminderSentAt && a.studentPhone
        ).length
      )
    )
  }, [location.pathname, dataVersion, settings.workingHours])
  React.useEffect(() => {
    void api.appInfo().then((i) => setVersion(i.version))
  }, [])

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col gap-1 border-r bg-sidebar px-3 py-4">
        <div className="flex items-center gap-3 px-1 pb-4">
          <img src={logo} alt="" className="size-11 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-col">
            <span className="text-sm leading-tight font-semibold">{settings.academyName || 'Academia'}</span>
            <span className="text-xs text-muted-foreground">Gestión de la academia</span>
          </div>
        </div>
        <NavItem to="/" icon={UsersIcon} end>
          Alumnos
        </NavItem>
        <NavItem to="/agenda" icon={CalendarDaysIcon} count={reminders}>
          Agenda
        </NavItem>
        <NavLink
          to="/envios"
          className={({ isActive }) =>
            cn(
              'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
              isActive && 'bg-accent font-medium text-accent-foreground'
            )
          }
        >
          <SendIcon className="size-4" />
          Envíos pendientes
          {pending > 0 && (
            <Badge key={pending} className="ml-auto animate-fade">
              {pending}
            </Badge>
          )}
        </NavLink>
        <NavItem to="/configuracion" icon={SettingsIcon}>
          Configuración
        </NavItem>
        <div className="mt-auto flex flex-col gap-3">
          <UpdateButton />
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-muted-foreground">v{version}</span>
            <ThemeMenu />
          </div>
        </div>
      </aside>
      <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
        <div key={location.pathname} className="animate-enter">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

export function PageHeader({ title, description, actions, breadcrumb }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; breadcrumb?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {breadcrumb && <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">{breadcrumb}</nav>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}
