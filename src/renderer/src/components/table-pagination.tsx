import * as React from 'react'
import { ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// Paginación de las tablas largas (alumnos, deudores, permisos, envíos pendientes).
// Hasta PAGINATE_FROM filas se ve todo junto, sin paginación.

export const PAGINATE_FROM = 25
const PAGE_SIZES = [10, 25, 50, 100]
const DEFAULT_SIZE = 25

/** Página en la que quedó cada lista, para que al volver de una ficha siga en la misma. */
const lastPage = new Map<string, { page: number; reset: string }>()

function readSize(id: string): number {
  try {
    const v = Number(localStorage.getItem(`filas-por-pagina:${id}`))
    return PAGE_SIZES.includes(v) ? v : DEFAULT_SIZE
  } catch {
    return DEFAULT_SIZE
  }
}

export interface Pagination<T> {
  /** Las filas de la página actual (todas si la lista es corta). */
  rows: T[]
  enabled: boolean
  page: number
  pages: number
  size: number
  total: number
  setPage: (page: number) => void
  setSize: (size: number) => void
}

/**
 * @param id nombre de la lista (recuerda filas por página y la página actual)
 * @param resetKey cuando cambia (búsqueda, filtros, orden), vuelve a la primera página
 */
export function usePagination<T>(all: T[], id: string, resetKey = ''): Pagination<T> {
  const [size, setSizeState] = React.useState(() => readSize(id))
  const [page, setPageState] = React.useState(() => {
    const saved = lastPage.get(id)
    return saved && saved.reset === resetKey ? saved.page : 0
  })

  const mounted = React.useRef(false)
  React.useEffect(() => {
    if (mounted.current) setPageState(0)
    mounted.current = true
  }, [resetKey])

  const enabled = all.length > PAGINATE_FROM
  const pages = enabled ? Math.max(1, Math.ceil(all.length / size)) : 1
  const current = Math.min(page, pages - 1)

  React.useEffect(() => {
    lastPage.set(id, { page: current, reset: resetKey })
  }, [id, current, resetKey])

  const rows = React.useMemo(() => (enabled ? all.slice(current * size, current * size + size) : all), [all, enabled, current, size])

  const setPage = React.useCallback((p: number) => {
    setPageState(p)
    // al cambiar de página se vuelve arriba, donde empieza la tabla
    document.querySelector('main')?.scrollTo({ top: 0 })
  }, [])

  const setSize = React.useCallback(
    (s: number) => {
      setSizeState(s)
      setPageState(0)
      try {
        localStorage.setItem(`filas-por-pagina:${id}`, String(s))
      } catch {
        /* sin almacenamiento: se usa el valor por defecto */
      }
    },
    [id]
  )

  return { rows, enabled, page: current, pages, size, total: all.length, setPage, setSize }
}

/** Barra de abajo de la tabla: cuántos hay, filas por página y botones de página. */
export function TablePagination<T>({ p, noun }: { p: Pagination<T>; noun: [singular: string, plural: string] }) {
  if (!p.enabled) return null
  const from = p.page * p.size + 1
  const to = Math.min(p.total, from + p.size - 1)
  const nav = (label: string, Icon: React.ElementType, target: number, disabled: boolean) => (
    <Hint label={label}>
      <span className="inline-flex">
        <Button variant="outline" size="icon" className="size-8" disabled={disabled} onClick={() => p.setPage(target)} aria-label={label}>
          <Icon />
        </Button>
      </span>
    </Hint>
  )
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1 text-sm">
      <span className="text-muted-foreground tabular-nums">
        {from}–{to} de {p.total} {p.total === 1 ? noun[0] : noun[1]}
      </span>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex items-center gap-2 font-medium">
          Filas por página
          <Select value={String(p.size)} onValueChange={(v) => p.setSize(Number(v))}>
            <SelectTrigger size="sm" className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {PAGE_SIZES.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <span className="font-medium tabular-nums">
          Página {p.page + 1} de {p.pages}
        </span>
        <div className="flex items-center gap-2">
          {nav('Primera página', ChevronsLeftIcon, 0, p.page === 0)}
          {nav('Página anterior', ChevronLeftIcon, p.page - 1, p.page === 0)}
          {nav('Página siguiente', ChevronRightIcon, p.page + 1, p.page >= p.pages - 1)}
          {nav('Última página', ChevronsRightIcon, p.pages - 1, p.page >= p.pages - 1)}
        </div>
      </div>
    </div>
  )
}
