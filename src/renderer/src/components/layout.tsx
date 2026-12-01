import * as React from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useNavigationType, useResolvedPath } from 'react-router-dom'
import { ArrowLeftIcon, CalendarDaysIcon, CalendarRangeIcon, ChartColumnIcon, ChartNoAxesCombinedIcon, ChevronRightIcon, DownloadIcon, SearchIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, RefreshCwIcon, SendIcon, SettingsIcon, UsersIcon } from 'lucide-react'
import { useModuleEnabled, useModules } from '@/modules'
import type { NavEntry } from '@/modules/types'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { useUpdater } from '@/hooks/use-updater'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Hint, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { Kbd } from '@/components/ui/kbd'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { CommandPalette, type PaletteScreen } from '@/components/command-palette'
import { toast } from 'sonner'
import logo from '@/assets/logo.png'
import { TITLEBAR_HEIGHT } from '@shared/api'
import { useSmoothWheel } from '@/lib/smooth-scroll'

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

/* Atajos del menú: Ctrl + número, fijos aunque se apague un módulo (así no cambian). */
const NAV_SHORTCUTS: Record<string, string> = {
  '/': '1',
  '/agenda': '2',
  '/permisos': '3',
  '/pagos': '4',
  '/envios': '5',
  '/estadisticas/mes': '6',
  '/configuracion': '7'
}

function NavItem({ to, icon: Icon, children, end, count }: { to: string; icon: React.ElementType; children: React.ReactNode; end?: boolean; count?: number }) {
  const collapsed = React.useContext(SidebarContext)
  // La clase se calcula acá (y no con la función de NavLink) porque el tooltip le pasa sus
  // propias clases al enlace y una función no se puede combinar.
  const isActive = !!useMatch({ path: useResolvedPath(to).pathname, end: !!end })
  const key = NAV_SHORTCUTS[to]
  return (
    // El atajo se muestra siempre al pasar el mouse; colapsada, también el nombre y el contador.
    <Hint side="right" label={collapsed ? (count ? `${children} · ${count}` : children) : children} shortcut={key && `Ctrl+${key}`}>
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
    </Hint>
  )
}

/** Las pantallas de Estadísticas (grupo plegable del menú). */
const STATS_ITEMS = [
  { to: '/estadisticas/mes', label: 'Resumen del mes', icon: CalendarDaysIcon },
  { to: '/estadisticas/anio', label: 'Resumen del año', icon: CalendarRangeIcon },
  { to: '/estadisticas/general', label: 'Resumen general', icon: ChartNoAxesCombinedIcon }
]
const STATS_OPEN_KEY = 'menu-estadisticas-abierto'

/** Subítem de un grupo del menú (con la línea a la izquierda). */
function SubNavItem({ to, label }: { to: string; label: string }) {
  // igual que NavItem: la clase se calcula acá porque el tooltip le pasa sus propias clases al enlace
  const isActive = !!useMatch({ path: to, end: true })
  const key = NAV_SHORTCUTS[to]
  return (
    <Hint side="right" label={label} shortcut={key && `Ctrl+${key}`}>
      <NavLink
        to={to}
        className={cn(
          'flex h-8 items-center rounded-md px-2.5 text-sm whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
          isActive && 'bg-accent font-medium text-accent-foreground'
        )}
      >
        <span className="truncate">{label}</span>
      </NavLink>
    </Hint>
  )
}

/**
 * Grupo del menú con subcategorías (como el sidebar de shadcn): se abre y se cierra con la
 * flecha y se recuerda. Con la barra colapsada, el ícono abre un menú al costado con las opciones.
 */
function NavGroup({ icon: Icon, label, base, items }: { icon: React.ElementType; label: string; base: string; items: typeof STATS_ITEMS }) {
  const collapsed = React.useContext(SidebarContext)
  const { pathname } = useLocation()
  const inside = pathname.startsWith(base)
  const [open, setOpen] = React.useState(() => {
    try {
      return localStorage.getItem(STATS_OPEN_KEY) !== '0'
    } catch {
      return true
    }
  })
  const change = (o: boolean) => {
    setOpen(o)
    try {
      localStorage.setItem(STATS_OPEN_KEY, o ? '1' : '0')
    } catch {
      // sin almacenamiento: igual se abre, solo que no se recuerda
    }
  }
  // al entrar a una de sus pantallas (con un atajo o desde el buscador), se abre solo
  React.useEffect(() => {
    if (inside) setOpen(true)
  }, [inside])
  const navigate = useNavigate()

  const row = (
    <>
      <Icon />
      <ItemLabel>{label}</ItemLabel>
      <ChevronRightIcon className={cn('ml-auto !size-3.5 transition-transform duration-200', fade, collapsed && 'opacity-0', open && 'rotate-90')} />
    </>
  )
  // cerrado (o con la barra colapsada) se marca el grupo si se está en una de sus pantallas
  const highlighted = inside && (collapsed || !open)

  return (
    <Collapsible open={open && !collapsed} onOpenChange={change}>
      {collapsed ? (
        <DropdownMenu>
          <SidebarTip label={label}>
            <DropdownMenuTrigger className={itemClass(highlighted)} aria-label={label}>
              {row}
            </DropdownMenuTrigger>
          </SidebarTip>
          <DropdownMenuContent side="right" align="start" className="min-w-48">
            {items.map((it) => (
              <DropdownMenuItem key={it.to} onSelect={() => navigate(it.to)} className={cn(pathname === it.to && 'bg-accent font-medium')}>
                <it.icon /> {it.label}
                {NAV_SHORTCUTS[it.to] && <Kbd className="ml-auto">Ctrl+{NAV_SHORTCUTS[it.to]}</Kbd>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <CollapsibleTrigger className={itemClass(highlighted)}>{row}</CollapsibleTrigger>
      )}
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        {/* la línea de la izquierda queda justo debajo del centro del ícono */}
        <div className="ml-[17px] flex flex-col gap-0.5 border-l py-0.5 pl-2">
          {items.map((it) => (
            <SubNavItem key={it.to} to={it.to} label={it.label} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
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

export function Layout() {
  const { settings, dataVersion, resetVersion } = useApp()
  useSmoothWheel(settings.smoothScroll)
  const location = useLocation()
  const [pending, setPending] = React.useState(0)

  const [version, setVersion] = React.useState('')
  // Scroll: al ir a una pantalla nueva, arriba de todo; al volver (Volver, Alt+←, botón del mouse),
  // donde estaba. Se recuerda por entrada del historial (location.key).
  const mainRef = React.useRef<HTMLElement>(null)
  const navType = useNavigationType()
  const scrolls = React.useRef(new Map<string, number>())
  const keyRef = React.useRef(location.key)
  React.useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    keyRef.current = location.key
    const target = navType === 'POP' ? (scrolls.current.get(location.key) ?? 0) : 0
    main.scrollTop = target
    if (!target) return
    // la pantalla carga sus datos un instante después: se reintenta hasta que haya alto para llegar
    let frame = 0
    const t0 = performance.now()
    const tick = () => {
      main.scrollTop = target
      if (Math.abs(main.scrollTop - target) > 1 && performance.now() - t0 < 1500) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const stop = () => cancelAnimationFrame(frame)
    main.addEventListener('wheel', stop, { once: true }) // si la usuaria scrollea, no pelearle
    return () => {
      stop()
      main.removeEventListener('wheel', stop)
    }
  }, [location.key, navType])
  const onScroll = React.useCallback((e: React.UIEvent<HTMLElement>) => {
    scrolls.current.set(keyRef.current, e.currentTarget.scrollTop)
  }, [])

  React.useEffect(() => {
    void api.pendingSends().then((p) => setPending(p.length))
  }, [location.pathname, dataVersion])
  const modules = useModules()
  React.useEffect(() => {
    // en modo desarrollo se aclara, para no confundirla con la app instalada (tienen el mismo número)
    void api.appInfo().then((i) => setVersion(i.isPackaged ? `v${i.version}` : `v${i.version} · desarrollo`))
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
  // Atajos: Ctrl+B colapsa el menú y Ctrl+1…7 va a cada pantalla (solo las que están prendidas).
  const navigate = useNavigate()
  const sendsOn = useModuleEnabled('sends')
  const statsOn = useModuleEnabled('stats')
  const navPaths = React.useMemo(
    () => ['/', ...modules.flatMap((m) => m.nav ?? []).map((n) => n.to), ...(sendsOn ? ['/envios'] : []), ...(statsOn ? ['/estadisticas/mes'] : []), '/configuracion'],
    [modules, sendsOn, statsOn]
  )
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Alt+← : volver a la pantalla anterior (como en el navegador)
      if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        navigate(-1)
        return
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
        return
      }
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggle()
        return
      }
      const to = navPaths.find((p) => NAV_SHORTCUTS[p] === e.key)
      if (to) {
        e.preventDefault()
        navigate(to)
      }
    }
    // botón "atrás" del mouse (el lateral)
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault()
        navigate(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [toggle, navigate, navPaths])

  // buscador general (Ctrl+K): las mismas pantallas del menú, con sus atajos
  const [paletteOpen, setPaletteOpen] = React.useState(false)
  const screens: PaletteScreen[] = [
    { to: '/', label: 'Alumnos', icon: UsersIcon },
    ...modules.flatMap((m) => m.nav ?? []).map((n) => ({ to: n.to, label: n.label, icon: n.icon })),
    ...(sendsOn ? [{ to: '/envios', label: 'Envíos pendientes', icon: SendIcon }] : []),
    ...(statsOn ? STATS_ITEMS.map((it) => ({ ...it, label: `Estadísticas: ${it.label.toLowerCase()}` })) : []),
    { to: '/configuracion', label: 'Configuración', icon: SettingsIcon }
  ].map((s) => ({ ...s, shortcut: NAV_SHORTCUTS[s.to] && `Ctrl+${NAV_SHORTCUTS[s.to]}` }))

  const ToggleIcon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon
  const toggleLabel = collapsed ? 'Expandir menú' : 'Colapsar menú'

  return (
    <SidebarContext.Provider value={collapsed}>
      <TooltipProvider delayDuration={300} skipDelayDuration={0}>
        <div className="flex h-full flex-col">
          <TitleBar collapsed={collapsed} name={settings.academyName || 'Academia'} onSearch={() => setPaletteOpen(true)} />
          <div className="flex min-h-0 flex-1">
          <aside
            className={cn(
              'flex shrink-0 flex-col gap-1 overflow-hidden border-r bg-sidebar px-3 pt-3 pb-4 transition-[width] duration-200 ease-linear',
              collapsed ? 'w-[61px]' : 'w-60'
            )}
          >
            <NavItem to="/" icon={UsersIcon} end>
              Alumnos
            </NavItem>
            {modules.flatMap((m) => m.nav ?? []).map((n) => (
              <ModuleNavItem key={n.to} entry={n} />
            ))}
            {sendsOn && (
              <NavItem to="/envios" icon={SendIcon} count={pending}>
                Envíos pendientes
              </NavItem>
            )}
            {statsOn && <NavGroup icon={ChartColumnIcon} label="Estadísticas" base="/estadisticas" items={STATS_ITEMS} />}
            <NavItem to="/configuracion" icon={SettingsIcon}>
              Configuración
            </NavItem>
            <div className="mt-auto flex flex-col gap-3">
              <div className="empty:hidden">
                <UpdateButton />
              </div>
              {/* Versión a la izquierda y botón de colapsar pegado a la derecha. Como el botón
                  va alineado a la derecha, acompaña al borde mientras la barra se achica. */}
              {/* sin gap: colapsada, el botón ocupa justo el ancho que queda */}
              <div className="flex items-center justify-between">
                <span className={cn('truncate indent-1 text-xs whitespace-nowrap text-muted-foreground', fade, collapsed && 'opacity-0')}>{version}</span>
                <Hint label={toggleLabel} shortcut="Ctrl+B" side={collapsed ? 'right' : 'top'}>
                  <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={toggleLabel} onClick={toggle}>
                    <ToggleIcon />
                  </Button>
                </Hint>
              </div>
            </div>
          </aside>
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} screens={screens} />
          <main ref={mainRef} onScroll={onScroll} className="min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            <div key={`${location.pathname}#${resetVersion}`} className="animate-enter">
              <Outlet />
            </div>
          </main>
          </div>
        </div>
      </TooltipProvider>
    </SidebarContext.Provider>
  )
}

/**
 * Barra de título propia (la ventana se crea con titleBarStyle 'hidden'): logo y nombre arriba
 * del menú, el buscador al medio y, a la derecha, el lugar de los botones de Windows
 * (minimizar, maximizar, cerrar), que dibuja el sistema con los colores que le manda la app.
 * Toda la franja sirve para arrastrar la ventana; lo que se toca va con app-region: no-drag.
 */
function TitleBar({ collapsed, name, onSearch }: { collapsed: boolean; name: string; onSearch: () => void }) {
  const ref = React.useRef<HTMLElement>(null)
  // al cambiar el tema, los botones de Windows toman el fondo y el color de texto de la barra
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const toHex = (css: string) => {
      const c = document.createElement('canvas').getContext('2d')
      if (!c) return '#000000'
      c.fillStyle = css
      c.fillRect(0, 0, 1, 1)
      const [r, g, b] = c.getImageData(0, 0, 1, 1).data
      return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
    }
    const send = () => {
      const s = getComputedStyle(el)
      window.bridge.setTitleBarColors?.(toHex(s.backgroundColor), toHex(s.color))
    }
    send()
    const obs = new MutationObserver(send)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])

  return (
    <header ref={ref} className="flex shrink-0 items-stretch border-b bg-sidebar text-sidebar-foreground [-webkit-app-region:drag]" style={{ height: TITLEBAR_HEIGHT }}>
      <div className={cn('flex shrink-0 items-center gap-2.5 overflow-hidden border-r px-4 transition-[width] duration-200 ease-linear', collapsed ? 'w-[61px]' : 'w-60')}>
        <img src={logo} alt="" className="size-[26px] shrink-0 rounded-full" />
        <span className={cn('truncate text-sm font-semibold whitespace-nowrap', fade, collapsed && 'opacity-0')}>{name}</span>
      </div>
      {/* a la derecha queda el lugar de los botones de Windows (~140 px) */}
      <div className="flex min-w-0 flex-1 items-center justify-center pr-[140px] pl-4">
        <Hint label="Buscar un alumno o una pantalla" shortcut="Ctrl+K">
          <button
            type="button"
            onClick={onSearch}
            className="flex h-7 w-full max-w-md items-center gap-2 rounded-md border bg-background/60 px-2.5 text-sm text-muted-foreground shadow-xs transition-colors outline-none [-webkit-app-region:no-drag] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50"
          >
            <SearchIcon className="size-4 shrink-0" />
            <span className="truncate">Buscar un alumno o una pantalla…</span>
            <Kbd className="ml-auto">Ctrl+K</Kbd>
          </button>
        </Hint>
      </div>
    </header>
  )
}

/** Hay una pantalla anterior dentro de la app (el historial del router guarda en qué paso va). */
function useCanGoBack(): boolean {
  useLocation() // vuelve a calcular en cada cambio de pantalla
  return ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
}

/** "Volver": a la pantalla anterior, aunque no esté en el breadcrumb (Alt+← o el botón "atrás" del mouse). */
function BackButton() {
  const navigate = useNavigate()
  if (!useCanGoBack()) return null
  return (
    <Hint label="Volver a la pantalla anterior" shortcut="Alt+←">
      <Button variant="ghost" size="sm" className="-ml-2.5 h-7 gap-1 px-2 text-muted-foreground" onClick={() => navigate(-1)}>
        <ArrowLeftIcon /> Volver
      </Button>
    </Hint>
  )
}

export interface Crumb {
  label: React.ReactNode
  /** Sin `to`: la pantalla actual si es el último, o una sección sin pantalla propia (solo texto). */
  to?: string
}

export function PageHeader({ title, description, actions, breadcrumb }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; breadcrumb?: Crumb[] }) {
  return (
    <div className="flex flex-col gap-3">
      {/* fila de arriba: Volver y, si hay, dónde estoy (breadcrumb) */}
      <div className="flex min-h-7 items-center gap-3 empty:hidden">
        <BackButton />
        {breadcrumb && (
          <Breadcrumb>
            <BreadcrumbList>
              {breadcrumb.map((c, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem>
                    {c.to ? (
                      <BreadcrumbLink asChild>
                        <Link to={c.to}>{c.label}</Link>
                      </BreadcrumbLink>
                    ) : i === breadcrumb.length - 1 ? (
                      <BreadcrumbPage>{c.label}</BreadcrumbPage>
                    ) : (
                      // una sección sin pantalla propia (p. ej. "Estadísticas"): solo texto
                      <span>{c.label}</span>
                    )}
                  </BreadcrumbItem>
                </React.Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        )}
      </div>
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
