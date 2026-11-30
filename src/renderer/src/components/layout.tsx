import * as React from 'react'
import { NavLink, Outlet, useLocation, useMatch, useResolvedPath } from 'react-router-dom'
import { DownloadIcon, MonitorIcon, MoonIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, RefreshCwIcon, SendIcon, SettingsIcon, SunIcon, UsersIcon } from 'lucide-react'
import { useModules } from '@/modules'
import type { NavEntry } from '@/modules/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useUpdater } from '@/hooks/use-updater'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { toast } from 'sonner'
import logo from '@/assets/logo.png'

/* Barra lateral colapsable: con el botón de abajo o Ctrl+B queda solo con los íconos.
   Se recuerda en esta computadora (localStorage). */
const COLLAPSED_KEY = 'barra-lateral-colapsada'
const SidebarContext = React.createContext(false)

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/** Con la barra colapsada, muestra el nombre al pasar el mouse. */
function SidebarTip({ label, children }: { label: React.ReactNode; children: React.ReactElement }) {
  const collapsed = React.useContext(SidebarContext)
  if (!collapsed) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

function NavItem({ to, icon: Icon, children, end, count }: { to: string; icon: React.ElementType; children: React.ReactNode; end?: boolean; count?: number }) {
  const collapsed = React.useContext(SidebarContext)
  // La clase se calcula acá (y no con la función de NavLink) porque el tooltip le pasa sus
  // propias clases al enlace y una función no se puede combinar.
  const isActive = !!useMatch({ path: useResolvedPath(to).pathname, end: !!end })
  return (
    <SidebarTip label={count ? `${children} · ${count}` : children}>
      <NavLink
        to={to}
        end={end}
        aria-label={collapsed ? String(children) : undefined}
        className={cn(
          'relative flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
          collapsed && 'w-9 justify-center px-0',
          isActive && 'bg-accent font-medium text-accent-foreground'
        )}
      >
        <Icon className="size-4 shrink-0" />
        {!collapsed && children}
        {!!count &&
          (collapsed ? (
            <span key={count} className="absolute top-1 right-1 size-2 animate-fade rounded-full bg-primary ring-2 ring-sidebar" />
          ) : (
            <Badge key={count} className="ml-auto animate-fade">
              {count}
            </Badge>
          ))}
      </NavLink>
    </SidebarTip>
  )
}

/** Entrada del menú que aporta un módulo (con su contador, si tiene). */
function ModuleNavItem({ entry }: { entry: NavEntry }) {
  const count = entry.useBadge ? entry.useBadge() : 0
  return (
    <NavItem to={entry.to} icon={entry.icon} count={count}>
      {entry.label}
    </NavItem>
  )
}

function UpdateButton() {
  const status = useUpdater()
  const collapsed = React.useContext(SidebarContext)
  if (collapsed) {
    if (status.state === 'available' || status.state === 'downloading')
      return (
        <SidebarTip label={`Bajando una versión nueva… ${status.state === 'downloading' ? `${status.percent}%` : ''}`}>
          <span className="flex size-9 animate-fade items-center justify-center text-muted-foreground">
            <DownloadIcon className="size-4" />
          </span>
        </SidebarTip>
      )
    if (status.state === 'downloaded')
      return (
        <SidebarTip label={`Reiniciar para actualizar a v${status.version}`}>
          <Button size="icon" className="animate-enter" aria-label="Reiniciar para actualizar" onClick={() => api.updaterInstall().catch((e) => toast.error(errorMessage(e)))}>
            <RefreshCwIcon />
          </Button>
        </SidebarTip>
      )
    return null
  }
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
  const collapsed = React.useContext(SidebarContext)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Tema">
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={collapsed ? 'start' : 'end'} side={collapsed ? 'right' : 'top'}>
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

  const [version, setVersion] = React.useState('')
  const mainRef = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  React.useEffect(() => {
    void api.pendingSends().then((p) => setPending(p.length))
  }, [location.pathname, dataVersion])
  const modules = useModules()
  React.useEffect(() => {
    void api.appInfo().then((i) => setVersion(i.version))
  }, [])

  const [collapsed, setCollapsed] = React.useState(readCollapsed)
  const toggle = React.useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1')
      } catch {
        // sin almacenamiento: igual cambia, solo que no se recuerda
      }
      return !c
    })
  }, [])
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const ToggleIcon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon
  const toggleLabel = collapsed ? 'Expandir menú' : 'Colapsar menú'

  return (
    <SidebarContext.Provider value={collapsed}>
    <TooltipProvider delayDuration={300} skipDelayDuration={0}>
    <div className="flex h-full">
      <aside
        className={cn(
          'flex shrink-0 flex-col gap-1 overflow-hidden border-r bg-sidebar py-4 transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          collapsed ? 'w-[61px] items-center px-3' : 'w-60 px-3'
        )}
      >
        <div className={cn('flex items-center gap-3 pb-4', collapsed ? 'justify-center' : 'px-1')}>
          <img src={logo} alt="" className={cn('shrink-0 rounded-full', collapsed ? 'size-9' : 'size-11')} />
          {!collapsed && (
            <div className="flex min-w-0 flex-col whitespace-nowrap">
              <span className="truncate text-sm leading-tight font-semibold">{settings.academyName || 'Academia'}</span>
              <span className="text-xs text-muted-foreground">Gestión de la academia</span>
            </div>
          )}
        </div>
        <NavItem to="/" icon={UsersIcon} end>
          Alumnos
        </NavItem>
        {modules.flatMap((m) => m.nav ?? []).map((n) => (
          <ModuleNavItem key={n.to} entry={n} />
        ))}
        <NavItem to="/envios" icon={SendIcon} count={pending}>
          Envíos pendientes
        </NavItem>
        <NavItem to="/configuracion" icon={SettingsIcon}>
          Configuración
        </NavItem>
        <div className={cn('mt-auto flex flex-col gap-3', collapsed && 'items-center')}>
          <UpdateButton />
          <div className={cn('flex items-center', collapsed ? 'flex-col gap-1' : 'justify-between px-1')}>
            {!collapsed && <span className="text-xs whitespace-nowrap text-muted-foreground">v{version}</span>}
            <div className={cn('flex items-center', collapsed ? 'flex-col-reverse gap-1' : 'gap-0.5')}>
              <ThemeMenu />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={toggleLabel} onClick={toggle}>
                    <ToggleIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side={collapsed ? 'right' : 'top'}>
                  {toggleLabel} <span className="ml-1 opacity-60">Ctrl+B</span>
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>
      </aside>
      <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
        <div key={location.pathname} className="animate-enter">
          <Outlet />
        </div>
      </main>
    </div>
    </TooltipProvider>
    </SidebarContext.Provider>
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
