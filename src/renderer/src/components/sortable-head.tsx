import * as React from 'react'
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react'
import { TableHead } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export type SortDir = 'asc' | 'desc'
export interface SortState<K extends string> {
  key: K | null
  dir: SortDir
}

/** Orden de tabla que se recuerda entre sesiones. Cada clic: ascendente → descendente → sin orden. */
export function useSort<K extends string>(storageKey: string): [SortState<K>, (key: K) => void] {
  const [sort, setSort] = React.useState<SortState<K>>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) return JSON.parse(raw) as SortState<K>
    } catch {
      /* sin almacenamiento: se usa el orden por defecto */
    }
    return { key: null, dir: 'asc' }
  })
  const toggle = React.useCallback(
    (key: K) =>
      setSort((s) => {
        const next: SortState<K> = s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : { key: null, dir: 'asc' }
        try {
          localStorage.setItem(storageKey, JSON.stringify(next))
        } catch {
          /* ignorar */
        }
        return next
      }),
    [storageKey]
  )
  return [sort, toggle]
}

export function SortableHead<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className
}: {
  label: string
  sortKey: K
  sort: SortState<K>
  onSort: (k: K) => void
  className?: string
}) {
  const active = sort.key === sortKey
  const Icon = !active ? ArrowUpDownIcon : sort.dir === 'asc' ? ArrowUpIcon : ArrowDownIcon
  return (
    <TableHead className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          '-ml-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 transition-colors hover:bg-accent hover:text-accent-foreground',
          active && 'text-foreground'
        )}
      >
        {label}
        <Icon className={cn('size-3.5 transition-opacity', active ? 'opacity-100' : 'opacity-40')} />
      </button>
    </TableHead>
  )
}
