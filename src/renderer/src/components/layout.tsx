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

/* Barra lateral colapsable (como el sidebar "icon" de shadcn): con el botón de abajo o Ctrl+B
   queda solo con los íconos. Se recuerda en esta computadora (localStorage).

   Para que se vea suave, al colapsar solo cambia el ancho de la barra (200 ms, velocidad
   constante, igual que shadcn): los íconos no se mueven y los textos no se sacan, los va
   tapando el borde a medida que se achica y se desvanecen. Se anima aunque Windows tenga
   "reducir animaciones": es un movimiento corto que hace la usuaria, y sin él el salto confunde. */
const COLLAPSED_KEY = 'barra-lateral-colapsada'
const SidebarContext = React.createContext(false)

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/** Mismo movimiento para todo lo que se desvanece al colapsar. */
const fade = 'transition-opacity duration-200 ease-linear'

/** Fila de la barra: el ícono queda siempre en el mismo lugar, colapsada o no. */
function itemClass(active = false) {
  return cn(
    'relative flex h-9 w-full shrink-0 items-center gap-2.5 overflow-hidden rounded-md px-2.5 text-left text-sm whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:size-4 [&>svg]:shrink-0',
    active && 'bg-accent font-medium text-accent-foreground'
  )
}

/** Texto de una fila: se desvanece al colapsar (no se saca, para que no salte). */
function ItemLabel({ children }: { children: React.ReactNode }) {
  const collapsed = React.useContext(SidebarContext)
  return <span className={cn('truncate', fade, collapsed && 'opacity-0')}>{children}</span>
}

/** Con la barra colapsada, muestra el nombre al pasar el mouse. El Tooltip está siempre
    (así colapsar no vuelve a crear la fila), pero solo se dibuja colapsada. */
function SidebarTip({ label, children }: { label: React.ReactNode; children: React.ReactElement }) {
  const collapsed = React.useContext(SidebarContext)
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {collapsed && <TooltipContent side="right">{label}</TooltipContent>}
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
      <NavLink to={to} end={end} aria-label={collapsed ? String(children) : undefined} className={itemClass(isActive)}>
        <Icon />
        <ItemLabel>{children}</ItemLabel>
        {!!count && (
          <>
            {/* el fundido del colapso va afuera: la animación de entrada del número fija su opacidad */}
            <span className={cn('ml-auto flex', fade, collapsed && 'opacity-0')}>
              <Badge key={count} className="animate-fade">
                {count}
              </Badge>
            </span>
            {/* colapsada, el contador pasa a ser un punto sobre el ícono */}
            <span className={cn('absolute top-1.5 left-[22px] size-2 rounded-full bg-primary ring-2 ring-sidebar', fade, !collapsed && 'opacity-0')} />
          </>
        )}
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
  const install = () => api.updaterInstall().catch((e) => toast.error(errorMessage(e)))
  if (status.state === 'available' || status.state === 'downloading') {
    const text = `Bajando una versión nueva… ${status.state === 'downloading' ? `${status.percent}%` : ''}`
    if (collapsed)
      return (
        <SidebarTip label={text}>
          <span className={cn(itemClass(), 'animate-fade hover:bg-transparent')}>
            <DownloadIcon />
          </span>
        </SidebarTip>
      )
    return (
      <div className="flex animate-fade flex-col gap-1.5 rounded-md border p-2.5 text-xs whitespace-nowrap text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <DownloadIcon className="size-3.5" /> {text}
        </span>
        <Progress value={status.state === 'downloading' ? status.percent : 0} />
      </div>
    )
  }
  if (status.state === 'downloaded') {
    if (collapsed)
      return (
        <SidebarTip label={`Reiniciar para actualizar a v${status.version}`}>
          <Button size="icon" className="animate-enter" aria-label="Reiniciar para actualizar" onClick={install}>
            <RefreshCwIcon />
          </Button>
        </SidebarTip>
      )
    return (
      <div className="flex animate-enter flex-col gap-1.5 whitespace-nowrap">
        <Button size="sm" className="w-full" onClick={install}>
          <RefreshCwIcon /> Reiniciar para actualizar
        </Button>
        <span className="px-1 text-center text-[11px] text-muted-foreground">v{status.version} lista · tarda unos segundos</span>
      </div>
    )
  }
  return null
}

const THEME_LABEL = { light: 'Tema claro', dark: 'Tema oscuro', system: 'Tema del sistema' } as const

function ThemeMenu() {
  const { settings, saveSettings } = useApp()
  const collapsed = React.useContext(SidebarContext)
  const Icon = settings.theme === 'dark' ? MoonIcon : settings.theme === 'light' ? SunIcon : MonitorIcon
  const label = THEME_LABEL[settings.theme] ?? 'Tema'
  return (
    <DropdownMenu>
      <SidebarTip label={label}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={itemClass()} aria-label={collapsed ? label : undefined}>
            <Icon />
            <ItemLabel>{label}</ItemLabel>
          </button>
        </DropdownMenuTrigger>
      </SidebarTip>
      <DropdownMenuContent align="start" side={collapsed ? 'right' : 'top'}>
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
              'flex shrink-0 flex-col gap-1 overflow-hidden border-r bg-sidebar px-3 py-4 transition-[width] duration-200 ease-linear',
              collapsed ? 'w-[61px]' : 'w-60'
            )}
          >
            <div className="flex items-center gap-3 pb-4">
              <img src={logo} alt="" className="size-9 shrink-0 rounded-full" />
              <div className={cn('flex min-w-0 flex-col whitespace-nowrap', fade, collapsed && 'opacity-0')}>
                <span className="truncate text-sm leading-tight font-semibold">{settings.academyName || 'Academia'}</span>
                <span className="truncate text-xs text-muted-foreground">Gestión de la academia{version && ` · v${version}`}</span>
              </div>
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
            <div className="mt-auto flex flex-col gap-1">
              <div className="pb-2 empty:hidden">
                <UpdateButton />
              </div>
              <ThemeMenu />
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" className={itemClass()} aria-label={toggleLabel} onClick={toggle}>
                    <ToggleIcon />
                    <ItemLabel>{toggleLabel}</ItemLabel>
                    <kbd className={cn('ml-auto font-sans text-xs text-muted-foreground/70', fade, collapsed && 'opacity-0')}>Ctrl+B</kbd>
                  </button>
                </TooltipTrigger>
                {collapsed && (
                  <TooltipContent side="right">
                    {toggleLabel} <span className="ml-1 opacity-60">Ctrl+B</span>
                  </TooltipContent>
                )}
              </Tooltip>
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
