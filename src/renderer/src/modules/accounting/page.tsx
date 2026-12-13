import * as React from 'react'
import { toast } from 'sonner'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { MinusIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { ENTRY_KIND_LABELS, type AccountingEntry, type AccountingReport, type EntryKind } from '@shared/accounting'
import { formatDate, todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { notifyDeleted } from '@/lib/undo'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { useConfirm } from '@/components/confirm'
import { PageHeader } from '@/components/layout'
import { monthLabel, NoData, PeriodNav, RankingChart, shiftMonth, shortMonth, Stat, StatGrid } from '@/components/stats'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TablePagination, usePagination } from '@/components/table-pagination'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { EntryDialog, type EntryTarget } from './entry-dialog'

type Unit = 'month' | 'year'
type Filter = 'all' | EntryKind

/** Primer y último día del mes ("2026-12") o del año ("2026"). */
function range(unit: Unit, period: string): [string, string] {
  if (unit === 'year') return [`${period}-01-01`, `${period}-12-31`]
  return [`${period}-01`, `${period}-31`]
}

const monthsChartConfig = {
  income: { label: 'Ingresos', color: 'var(--chart-3)' },
  expense: { label: 'Egresos', color: 'var(--chart-5)' }
} satisfies ChartConfig

/** Contabilidad: egresos y otros ingresos de la academia, con el resultado del mes o del año. */
export function AccountingPage() {
  const { settings, dataVersion } = useApp()
  const paymentsOn = useModuleEnabled('payments')
  const currentMonth = todayIso().slice(0, 7)
  const [unit, setUnit] = React.useState<Unit>('month')
  const [month, setMonth] = React.useState(currentMonth)
  const [year, setYear] = React.useState(currentMonth.slice(0, 4))
  const [filter, setFilter] = React.useState<Filter>('all')
  const [data, setData] = React.useState<AccountingReport | null>(null)
  const [target, setTarget] = React.useState<EntryTarget | null>(null)
  const [confirm, confirmElement] = useConfirm()
  const money = (n: number) => formatMoney(n, settings.currency)

  const period = unit === 'month' ? month : year
  const [from, to] = range(unit, period)
  const load = React.useCallback(() => {
    void api.accountingReport(from, to).then(setData)
  }, [from, to])
  React.useEffect(load, [load, dataVersion])

  const rows = (data?.entries ?? []).filter((e) => filter === 'all' || e.kind === filter)
  const pages = usePagination(rows, 'contabilidad', `${period}-${filter}`)

  async function remove(e: AccountingEntry) {
    const ok = await confirm({
      title: `¿Borrar este ${ENTRY_KIND_LABELS[e.kind].singular.toLowerCase()}?`,
      description: `${e.categoryName}${e.description ? ` · ${e.description}` : ''} · ${formatDate(e.date)} · ${money(e.amount)}`,
      action: 'Borrar'
    })
    if (!ok) return
    try {
      await api.accountingDelete(e.id)
      notifyDeleted('Movimiento borrado', load)
      load()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const periodLabel = unit === 'month' ? monthLabel(month) : year
  const nav =
    unit === 'month' ? (
      <PeriodNav
        unit="Mes"
        label={monthLabel(month)}
        onPrev={() => setMonth((m) => shiftMonth(m, -1))}
        onNext={() => setMonth((m) => shiftMonth(m, 1))}
        canNext={month < currentMonth}
        onCurrent={month !== currentMonth ? () => setMonth(currentMonth) : undefined}
        currentLabel="Este mes"
      />
    ) : (
      <PeriodNav
        unit="Año"
        label={year}
        onPrev={() => setYear((y) => String(Number(y) - 1))}
        onNext={() => setYear((y) => String(Number(y) + 1))}
        canNext={year < currentMonth.slice(0, 4)}
        onCurrent={year !== currentMonth.slice(0, 4) ? () => setYear(currentMonth.slice(0, 4)) : undefined}
        currentLabel="Este año"
      />
    )

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Contabilidad"
        description="Gastos de la academia y otros ingresos, con el resultado de cada mes."
        actions={
          <>
            <Button variant="outline" onClick={() => setTarget({ kind: 'income' })}>
              <PlusIcon /> Registrar ingreso
            </Button>
            <Button onClick={() => setTarget({ kind: 'expense' })}>
              <MinusIcon /> Registrar egreso
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup type="single" variant="outline" value={unit} onValueChange={(v) => v && setUnit(v as Unit)}>
          <ToggleGroupItem value="month" className={cn('px-4', TOGGLE_ON_PRIMARY)}>
            Mes
          </ToggleGroupItem>
          <ToggleGroupItem value="year" className={cn('px-4', TOGGLE_ON_PRIMARY)}>
            Año
          </ToggleGroupItem>
        </ToggleGroup>
        {nav}
      </div>

      {data && (
        <div key={`${unit}-${period}`} className="flex animate-fade flex-col gap-6">
          <StatGrid>
            <Stat
              label="Ingresos"
              value={money(data.income)}
              detail={paymentsOn ? `${money(data.studentPayments)} de alumnos · ${money(data.otherIncome)} otros` : undefined}
            />
            <Stat label="Egresos" value={money(data.expense)} />
            <Stat
              label="Resultado"
              value={<span className={cn(data.result < 0 && 'text-destructive')}>{money(data.result)}</span>}
              detail={data.result < 0 ? 'Se gastó más de lo que entró' : 'Ingresos menos egresos'}
            />
          </StatGrid>

          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Mes a mes</CardTitle>
              <CardDescription>
                Ingresos y egresos de los últimos 12 meses{unit === 'year' ? ` (${year})` : ''}
                {paymentsOn ? '; los ingresos incluyen los pagos de los alumnos' : ''}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={monthsChartConfig} className="aspect-auto h-64 w-full">
                <BarChart data={data.months} margin={{ left: 4, right: 4, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(m: string) => shortMonth(m, unit === 'month')} />
                  <YAxis tickLine={false} axisLine={false} width={88} tickFormatter={(v: number) => money(v)} />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent labelFormatter={(m) => <span className="capitalize">{monthLabel(String(m))}</span>} valueFormatter={money} />}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="income" fill="var(--color-income)" radius={4} maxBarSize={22} />
                  <Bar dataKey="expense" fill="var(--color-expense)" radius={4} maxBarSize={22} />
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-6">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Egresos por tipo</CardTitle>
                <CardDescription>En qué se gastó en {periodLabel}.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.expenseByCategory.length ? (
                  <RankingChart rows={data.expenseByCategory} valueKey="total" label="Egresos" format={money} />
                ) : (
                  <NoData>No hay egresos cargados en {periodLabel}.</NoData>
                )}
              </CardContent>
            </Card>
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Ingresos por tipo</CardTitle>
                <CardDescription>De dónde entró la plata en {periodLabel}.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.incomeByCategory.length ? (
                  <RankingChart rows={data.incomeByCategory} valueKey="total" label="Ingresos" format={money} />
                ) : (
                  <NoData>No hay ingresos en {periodLabel}.</NoData>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold">Movimientos</h2>
              <p className="text-sm text-muted-foreground">
                Egresos y otros ingresos de {periodLabel}.{paymentsOn ? ' Los pagos de los alumnos están en Pagos y en la ficha de cada uno.' : ''}
              </p>
            </div>
            <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => v && setFilter(v as Filter)}>
              <ToggleGroupItem value="all" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                Todos
              </ToggleGroupItem>
              <ToggleGroupItem value="expense" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                Egresos
              </ToggleGroupItem>
              <ToggleGroupItem value="income" className={cn('px-3', TOGGLE_ON_PRIMARY)}>
                Ingresos
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="-mt-3 overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Forma de pago</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.rows.map((e) => (
                  <ContextMenu key={e.id}>
                    <ContextMenuTrigger asChild>
                      <TableRow className="data-[state=open]:bg-muted">
                        <TableCell className="pl-4 tabular-nums">{formatDate(e.date)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Badge variant={e.kind === 'income' ? 'success' : 'secondary'}>{ENTRY_KIND_LABELS[e.kind].singular}</Badge>
                            <span>{e.categoryName}</span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-72">
                          <div className="truncate">{e.description || <span className="text-muted-foreground">—</span>}</div>
                          {e.note && <div className="truncate text-xs text-muted-foreground">{e.note}</div>}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{e.method || '—'}</TableCell>
                        <TableCell className={cn('text-right font-medium tabular-nums', e.kind === 'income' && 'text-success')}>
                          {e.kind === 'income' ? '+' : '−'} {money(e.amount)}
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          <div className="flex justify-end gap-1">
                            <Hint label="Editar">
                              <Button size="icon" variant="ghost" className="size-8" onClick={() => setTarget({ kind: e.kind, entry: e })} aria-label="Editar">
                                <PencilIcon />
                              </Button>
                            </Hint>
                            <Hint label="Borrar">
                              <Button size="icon" variant="ghost" className="size-8" onClick={() => void remove(e)} aria-label="Borrar">
                                <Trash2Icon />
                              </Button>
                            </Hint>
                          </div>
                        </TableCell>
                      </TableRow>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-56">
                      <ContextMenuLabel>
                        {ENTRY_KIND_LABELS[e.kind].singular} · {money(e.amount)}
                      </ContextMenuLabel>
                      <ContextMenuItem onSelect={() => setTarget({ kind: e.kind, entry: e })}>
                        <PencilIcon /> Editar
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem variant="destructive" onSelect={() => void remove(e)}>
                        <Trash2Icon /> Borrar
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                      {filter === 'income' ? 'No hay otros ingresos' : filter === 'expense' ? 'No hay egresos' : 'No hay movimientos'} en {periodLabel}. Cargalos con
                      “Registrar egreso” o “Registrar ingreso”.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <TablePagination p={pages} noun={['movimiento', 'movimientos']} />
        </div>
      )}
      <EntryDialog target={target} onOpenChange={(o) => !o && setTarget(null)} onSaved={load} />
      {confirmElement}
    </div>
  )
}
