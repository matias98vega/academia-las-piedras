import * as React from 'react'
import { PinLockButton } from '@/components/pin'
import { createPortal } from 'react-dom'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useNavigationType, useResolvedPath } from 'react-router-dom'
import { ArrowLeftIcon, CalendarDaysIcon, CalendarRangeIcon, ChartNoAxesCombinedIcon, CircleHelpIcon, DownloadIcon, ListTodoIcon, SearchIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, RefreshCwIcon, SendIcon, SettingsIcon, UsersIcon } from 'lucide-react'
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
import { CommandPalette, type PaletteScreen } from '@/components/command-palette'
import { LicenseBanner, useLicense } from '@/components/license'
import { toast } from 'sonner'
import { AcademyLogo } from '@/components/academy-logo'
import { TITLEBAR_HEIGHT } from '@shared/api'
import { useSmoothWheel } from '@/lib/smooth-scroll'
import { todoCount } from '@shared/todo'
import { comboFromEvent, SHORTCUT_ACTIONS, shortcutLabel } from '@shared/shortcuts'
import { navShortcutLabel, useShortcuts } from '@/hooks/use-shortcuts'
import { SlidingIndicator, useSlidingIndicator } from '@/components/ui/sliding-indicator'
import { RollingNumber } from '@/components/ui/rolling-number'
import { Tour, TourProvider } from '@/components/tour'
import { tourSteps } from '@/components/tour-steps'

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
    'relative flex h-8 w-full shrink-0 items-center gap-2 overflow-hidden rounded-md px-2 text-left text-sm whitespace-nowrap text-foreground/85 outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:size-4 [&>svg]:shrink-0',
    // la pantalla actual: pastilla del color principal (como "Quick Create" del sidebar de shadcn)
    active && 'bg-primary font-medium text-primary-foreground shadow-xs hover:bg-primary/90 hover:text-primary-foreground'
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


function NavItem({ to, icon: Icon, children, end, count, also }: { to: string; icon: React.ElementType; children: React.ReactNode; end?: boolean; count?: number; also?: string[] }) {
  const collapsed = React.useContext(SidebarContext)
  // La clase se calcula acá (y no con la función de NavLink) porque el tooltip le pasa sus
  // propias clases al enlace y una función no se puede combinar.
  const { pathname } = useLocation()
  // `also`: otras rutas que son parte de esta sección (la ficha del alumno es parte de Alumnos)
  const isActive = !!useMatch({ path: useResolvedPath(to).pathname, end: !!end }) || !!also?.some((p) => pathname.startsWith(p))
  const shortcuts = useShortcuts()
  return (
    // El atajo se muestra siempre al pasar el mouse; colapsada, también el nombre y el contador.
    <Hint side="right" label={collapsed ? (count ? `${children} · ${count}` : children) : children} shortcut={navShortcutLabel(shortcuts, to)}>
      <NavLink to={to} end={end} aria-label={collapsed ? String(children) : undefined} data-nav-active={isActive ? '' : undefined} data-tour={`nav:${to}`} className={itemClass(isActive)}>
        <Icon />
        <ItemLabel>{children}</ItemLabel>
        {!!count && (
          <>
            {/* el fundido del colapso va afuera: la animación de entrada del número fija su opacidad */}
            <span className={cn('ml-auto flex', fade, collapsed && 'opacity-0')}>
              <Badge variant={isActive ? 'secondary' : 'default'} className="animate-fade">
                <RollingNumber value={count} fromZero={false} />
              </Badge>
            </span>
            {/* colapsada, el contador pasa a ser un punto sobre el ícono */}
            <span className={cn('absolute top-1 left-[20px] size-2 rounded-full ring-2', isActive ? 'bg-primary-foreground ring-primary' : 'bg-primary ring-sidebar', fade, !collapsed && 'opacity-0')} />
          </>
        )}
      </NavLink>
    </Hint>
  )
}

/** Las pantallas de Estadísticas (grupo del menú). */
const STATS_ITEMS = [
  { to: '/estadisticas/mes', label: 'Resumen del mes', icon: CalendarDaysIcon },
  { to: '/estadisticas/anio', label: 'Resumen del año', icon: CalendarRangeIcon },
  { to: '/estadisticas/general', label: 'Resumen general', icon: ChartNoAxesCombinedIcon }
]

/**
 * Grupo del menú con título (como "Documents" en el sidebar de shadcn). Con la barra
 * colapsada el título se desvanece y queda una rayita que separa los íconos.
 */
function NavSection({ label, tour, children }: { label: string; tour?: string; children: React.ReactNode }) {
  const collapsed = React.useContext(SidebarContext)
  return (
    <div className="flex flex-col gap-1 pt-4" data-tour={tour}>
      <div className="relative flex h-6 items-center px-2">
        <span className={cn('text-xs font-medium whitespace-nowrap text-muted-foreground', fade, collapsed && 'opacity-0')}>{label}</span>
        <span className={cn('absolute inset-x-2 top-1/2 h-px bg-border', fade, !collapsed && 'opacity-0')} />
      </div>
      {children}
    </div>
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

/** Lugar de la cabecera del panel donde cada pantalla pone su breadcrumb (ver PageHeader). */
const CrumbSlot = React.createContext<HTMLElement | null>(null)

/** Nombre de la sección en la que se está, para la cabecera del panel. */
function sectionTitle(pathname: string, nav: NavEntry[]): string {
  if (pathname === '/' || pathname.startsWith('/alumnos') || pathname.startsWith('/clases')) return 'Alumnos'
  if (pathname.startsWith('/para-hacer')) return 'Pendientes'
  if (pathname.startsWith('/envios')) return 'Envíos pendientes'
  if (pathname.startsWith('/estadisticas')) return 'Estadísticas'
  if (pathname.startsWith('/configuracion')) return 'Configuración'
  if (pathname.startsWith('/ayuda')) return 'Ayuda'
  return nav.find((n) => pathname.startsWith(n.to))?.label ?? ''
}

export function Layout() {
  const { settings, saveSettings, ready, dataVersion, resetVersion } = useApp()
  useSmoothWheel(settings.smoothScroll)
  // recorrido guiado: solo la primera vez (después, desde Ayuda)
  const [tourOpen, setTourOpen] = React.useState(false)
  const startTour = React.useCallback(() => setTourOpen(true), [])
  const steps = React.useMemo(() => tourSteps(settings.academyName), [settings.academyName])
  const termsPending = useLicense().view.termsPending // primero, aceptar los términos
  React.useEffect(() => {
    if (!ready || settings.tourDone || termsPending) return
    const t = window.setTimeout(() => setTourOpen(true), 700) // que primero se dibuje la pantalla
    return () => window.clearTimeout(t)
  }, [ready, settings.tourDone, termsPending])
  const closeTour = React.useCallback(() => {
    setTourOpen(false)
    if (!settings.tourDone) void saveSettings({ tourDone: true })
  }, [settings.tourDone, saveSettings])
  const location = useLocation()
  const [pending, setPending] = React.useState(0)
  const [todo, setTodo] = React.useState(0)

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
    void api.todoList().then((t) => setTodo(todoCount(t)))
  }, [location.pathname, dataVersion])
  const modules = useModules()
  React.useEffect(() => {
    // en modo desarrollo se aclara, para no confundirla con la app instalada (tienen el mismo número)
    void api.appInfo().then((i) => setVersion(i.isPackaged ? `v${i.version}` : `v${i.version} · desarrollo`))
  }, [])

  const [collapsed, setCollapsed] = React.useState(readCollapsed)
  const [crumbSlot, setCrumbSlot] = React.useState<HTMLElement | null>(null)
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
  // Atajos de teclado (los de fábrica o los de Configuración → Atajos de teclado). Las pantallas
  // de un módulo apagado no responden.
  const navigate = useNavigate()
  const sendsOn = useModuleEnabled('sends')
  const statsOn = useModuleEnabled('stats')
  const shortcuts = useShortcuts()
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const combo = comboFromEvent(e)
      if (!combo) return
      const action = SHORTCUT_ACTIONS.find((a) => shortcuts[a.id] === combo)
      if (!action) return
      if (action.module && settings.modules[action.module] === false) return
      e.preventDefault()
      if (action.to) navigate(action.to)
      else if (action.id === 'search') setPaletteOpen((o) => !o)
      else if (action.id === 'toggleMenu') toggle()
      else if (action.id === 'back') navigate(-1)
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
  }, [toggle, navigate, shortcuts, settings.modules])

  // buscador general (Ctrl+K): las mismas pantallas del menú, con sus atajos
  const [paletteOpen, setPaletteOpen] = React.useState(false)
  const screens: PaletteScreen[] = [
    { to: '/para-hacer', label: 'Pendientes', icon: ListTodoIcon },
    { to: '/', label: 'Alumnos', icon: UsersIcon },
    ...modules.flatMap((m) => m.nav ?? []).map((n) => ({ to: n.to, label: n.label, icon: n.icon })),
    ...(sendsOn ? [{ to: '/envios', label: 'Envíos pendientes', icon: SendIcon }] : []),
    ...(statsOn ? STATS_ITEMS.map((it) => ({ ...it, label: `Estadísticas: ${it.label.toLowerCase()}` })) : []),
    { to: '/configuracion', label: 'Configuración', icon: SettingsIcon },
    { to: '/ayuda', label: 'Ayuda', icon: CircleHelpIcon }
  ].map((s) => ({ ...s, shortcut: navShortcutLabel(shortcuts, s.to) }))

  const ToggleIcon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon
  const toggleLabel = collapsed ? 'Expandir menú' : 'Colapsar menú'

  const nav = useSlidingIndicator<HTMLElement>('[data-nav-active]', 'a')
  return (
    <SidebarContext.Provider value={collapsed}>
      <TooltipProvider delayDuration={300} skipDelayDuration={0}>
        <div className="flex h-full flex-col bg-sidebar">
          <TitleBar collapsed={collapsed} name={settings.academyName || 'Academia'} onSearch={() => setPaletteOpen(true)} />
          <div className="flex min-h-0 flex-1">
          <aside
            ref={nav.ref}
            data-sliding={nav.box ? '' : undefined}
            className={cn(
              'relative flex shrink-0 flex-col gap-1 overflow-hidden px-2 pt-2 pb-3 transition-[width] duration-200 ease-linear',
              collapsed ? 'w-12' : 'w-60'
            )}
          >
            {/* la pastilla de la pantalla actual viaja de una entrada a otra */}
            <SlidingIndicator box={nav.box} axis="y" className="rounded-md bg-primary shadow-xs" />
            {/* logo grande y centrado debajo del nombre (la barra de título); colapsada, chico */}
            <div className={cn('flex shrink-0 items-center justify-center transition-[height] duration-200 ease-linear', collapsed ? 'h-10' : 'h-24')}>
              <AcademyLogo className={cn('transition-[width,height] duration-200 ease-linear', collapsed ? 'size-8' : 'size-20')} />
            </div>
            <div className="mb-1 h-px shrink-0 bg-border" />
            <NavItem to="/para-hacer" icon={ListTodoIcon} count={todo}>
              Pendientes
            </NavItem>
            <NavItem to="/" icon={UsersIcon} end also={['/alumnos', '/clases']}>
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
            {statsOn && (
              <NavSection label="Estadísticas" tour="estadisticas">
                {STATS_ITEMS.map((it) => (
                  <NavItem key={it.to} to={it.to} icon={it.icon}>
                    {it.label}
                  </NavItem>
                ))}
              </NavSection>
            )}
            <div className="mt-auto flex flex-col gap-1">
              <div className="mb-2 empty:hidden">
                <UpdateButton />
              </div>
              <NavItem to="/ayuda" icon={CircleHelpIcon}>
                Ayuda
              </NavItem>
              <NavItem to="/configuracion" icon={SettingsIcon}>
                Configuración
              </NavItem>
              <span className={cn('h-6 truncate px-2 pt-1.5 text-xs whitespace-nowrap text-muted-foreground', fade, collapsed && 'opacity-0')}>{version}</span>
            </div>
          </aside>
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} screens={screens} />
          <Tour steps={steps} open={tourOpen} onClose={closeTour} />
          {/* panel principal: flota sobre el fondo, con bordes redondeados (sidebar "inset" de shadcn) */}
          <div className="mr-2 mb-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-background shadow-sm">
            <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
              <Hint label={toggleLabel} shortcut={shortcutLabel(shortcuts.toggleMenu) || undefined}>
                <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={toggleLabel} data-tour="menu" onClick={toggle}>
                  <ToggleIcon />
                </Button>
              </Hint>
              <span className="mr-1 h-4 w-px bg-border" />
              <BackButton />
              {/* si la pantalla tiene breadcrumb va acá; si no, el nombre de la sección */}
              <div ref={setCrumbSlot} className="peer flex min-w-0 items-center empty:hidden" />
              <span className="hidden pl-1 text-sm font-medium peer-empty:inline">{sectionTitle(location.pathname, modules.flatMap((m) => m.nav ?? []))}</span>
            </div>
            <LicenseBanner onOpenSettings={() => navigate('/configuracion', { state: { section: 'license' } })} />
            <main ref={mainRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
              <div key={`${location.pathname}#${resetVersion}`} className="animate-enter">
                <CrumbSlot.Provider value={crumbSlot}>
                  <TourProvider start={startTour}>
                    <Outlet />
                  </TourProvider>
                </CrumbSlot.Provider>
              </div>
            </main>
          </div>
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
  const searchKey = shortcutLabel(useShortcuts().search)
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
    <header ref={ref} className="flex shrink-0 items-stretch bg-sidebar text-sidebar-foreground [-webkit-app-region:drag]" style={{ height: TITLEBAR_HEIGHT }}>
      {/* el nombre, centrado sobre el menú (el logo va debajo, en el menú) */}
      <div className={cn('flex shrink-0 items-center justify-center overflow-hidden px-2 transition-[width] duration-200 ease-linear', collapsed ? 'w-12' : 'w-60')}>
        <span className={cn('truncate text-sm font-semibold whitespace-nowrap', fade, collapsed && 'opacity-0')}>{name}</span>
      </div>
      {/* a la derecha queda el lugar de los botones de Windows (~140 px) */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2 pr-[140px] pl-4">
        <button
          type="button"
          onClick={onSearch}
          data-tour="buscar"
          className="flex h-7 w-full max-w-md items-center gap-2 rounded-md border bg-background/60 px-2.5 text-sm text-muted-foreground shadow-xs transition-colors outline-none [-webkit-app-region:no-drag] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50"
        >
          <SearchIcon className="size-4 shrink-0" />
          <span className="truncate">Buscar un alumno o una pantalla…</span>
          {searchKey && <Kbd className="ml-auto">{searchKey}</Kbd>}
        </button>
        <PinLockButton />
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
      <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-muted-foreground" onClick={() => navigate(-1)}>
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

function PageBreadcrumb({ items }: { items: Crumb[] }) {
  return (
    <Breadcrumb className="pl-1">
      <BreadcrumbList>
        {items.map((c, i) => (
          <React.Fragment key={i}>
            {i > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {c.to ? (
                <BreadcrumbLink asChild>
                  <Link to={c.to}>{c.label}</Link>
                </BreadcrumbLink>
              ) : i === items.length - 1 ? (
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
  )
}

export function PageHeader({ title, description, actions, breadcrumb }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; breadcrumb?: Crumb[] }) {
  const slot = React.useContext(CrumbSlot)
  return (
    <div className="flex flex-col gap-3">
      {/* dónde estoy (breadcrumb): va arriba, en la cabecera del panel */}
      {breadcrumb && slot && createPortal(<PageBreadcrumb items={breadcrumb} />, slot)}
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
