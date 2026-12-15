import * as React from 'react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { BookOpenCheckIcon } from 'lucide-react'
import type { StatsPeriod, YearSummary } from '@shared/types'
import { MONTHS } from '@shared/agenda'
import { todayIso } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { PageHeader } from '@/components/layout'
import { DonutChart, DonutLegend, hoursLabel, NoData, passRate, PeriodNav, RankingChart, shortMonth } from '@/components/stats'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { RollingNumber } from '@/components/ui/rolling-number'
import { SlidingIndicator, useSlidingIndicator } from '@/components/ui/sliding-indicator'

type Metric = 'lessons' | 'newStudents' | 'examsPassed' | 'noShows' | 'collected'

/** Gráfico del año mes a mes: se elige qué mirar tocando las tarjetas de arriba. */
function MonthlyChart({ data, currency, metrics }: { data: YearSummary; currency: string; metrics: { key: Metric; label: string; total: string; detail?: string }[] }) {
  const [metric, setMetric] = React.useState<Metric>('lessons')
  const current = metrics.find((m) => m.key === metric) ?? metrics[0]
  const money = current.key === 'collected'
  const config = { [current.key]: { label: current.label, color: 'var(--chart-1)' } } satisfies ChartConfig
  const fmt = (v: number) => (money ? formatMoney(v, currency) : v.toLocaleString('es-UY'))
  const tabs = useSlidingIndicator<HTMLDivElement>(':scope > [data-active=true]', ':scope > [role=tab]')
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex flex-col items-stretch gap-0 border-b !p-0">
        <div className="flex flex-col gap-1 border-b px-6 py-4">
          <CardTitle>Mes a mes</CardTitle>
          <CardDescription>Tocá un número para verlo en el gráfico.</CardDescription>
        </div>
        <div ref={tabs.ref} className="relative grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]" role="tablist" aria-label="Qué mostrar">
          {/* la rayita de la elegida se desliza de un número a otro */}
          <SlidingIndicator box={tabs.box} underline className="z-10 bg-primary" />
          {metrics.map((m) => (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={metric === m.key}
              data-active={metric === m.key}
              onClick={() => setMetric(m.key)}
              className="relative flex flex-col justify-center gap-1 border-l px-6 py-4 text-left transition-colors outline-none first:border-l-0 hover:bg-accent/40 focus-visible:bg-accent/40 data-[active=true]:bg-muted/60 "
            >
              <span className="text-xs whitespace-nowrap text-muted-foreground">{m.label}</span>
              <span className="text-lg leading-none font-semibold whitespace-nowrap tabular-nums sm:text-2xl">
                <RollingNumber value={m.total} />
              </span>
              <span className="min-h-4 text-xs whitespace-nowrap text-muted-foreground">{m.detail}</span>
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="px-2 pt-4 pb-4 sm:px-6">
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={data.months} margin={{ left: 4, right: 4, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="key" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(k: string) => shortMonth(k)} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={money ? 72 : 28} tickFormatter={fmt} />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent labelFormatter={(l) => <span className="capitalize">{MONTHS[Number(String(l).slice(5, 7)) - 1]}</span>} valueFormatter={fmt} />}
            />
            <Bar key={current.key} dataKey={current.key} fill={`var(--color-${current.key})`} radius={4} maxBarSize={40} />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

/** Pruebas aprobadas y no aprobadas, mes a mes (barras apiladas). */
function ExamsChart({ months }: { months: StatsPeriod[] }) {
  const config = {
    examsPassed: { label: 'Aprobó', color: 'var(--chart-3)' },
    examsFailed: { label: 'No aprobó', color: 'var(--chart-2)' }
  } satisfies ChartConfig
  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full">
      <BarChart data={months} margin={{ left: 4, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="key" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(k: string) => shortMonth(k)} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(l) => <span className="capitalize">{MONTHS[Number(String(l).slice(5, 7)) - 1]}</span>} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="examsPassed" stackId="a" fill="var(--color-examsPassed)" maxBarSize={40} />
        <Bar dataKey="examsFailed" stackId="a" fill="var(--color-examsFailed)" radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ChartContainer>
  )
}

/** Estadísticas → Resumen del año. */
export function StatsYearPage() {
  const { settings, dataVersion } = useApp()
  const agendaOn = useModuleEnabled('agenda')
  const paymentsOn = useModuleEnabled('payments')
  const current = Number(todayIso().slice(0, 4))
  const [year, setYear] = React.useState(current)
  const [data, setData] = React.useState<YearSummary | null>(null)

  React.useEffect(() => {
    void api.yearSummary(year).then(setData)
  }, [year, dataVersion])

  const t = data?.totals
  const exams = t ? passRate(t.examsPassed, t.examsFailed) : null
  const empty = t && !t.lessons && !t.newStudents && !t.examsPassed && !t.examsFailed && !t.collected && !t.noShows

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={[{ label: 'Estadísticas' }, { label: 'Resumen del año' }]}
        title="Resumen del año"
        description="Cómo viene el año, mes a mes: clases, alumnos nuevos, pruebas y lo cobrado."
        actions={
          <PeriodNav
            unit="Año"
            label={String(year)}
            onPrev={() => setYear((y) => y - 1)}
            onNext={() => setYear((y) => y + 1)}
            canPrev={!!data && year > data.firstYear}
            canNext={year < current}
            onCurrent={year !== current ? () => setYear(current) : undefined}
            currentLabel="Este año"
          />
        }
      />

      {data && t && (
        <div key={year} className="flex animate-fade flex-col gap-6">
          {empty ? (
            <Card>
              <Empty className="py-10">
                <EmptyHeader>
                  <EmptyMedia>
                    <BookOpenCheckIcon />
                  </EmptyMedia>
                  <EmptyTitle>No hay nada cargado en {year}</EmptyTitle>
                  <EmptyDescription>Cuando se carguen clases, alumnos o pagos de ese año, acá vas a ver cómo fue mes a mes.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </Card>
          ) : (
            <>
              <MonthlyChart
                data={data}
                currency={settings.currency}
                metrics={[
                  { key: 'lessons' as const, label: 'Clases dadas', total: t.lessons.toLocaleString('es-UY'), detail: hoursLabel(t.hours) },
                  { key: 'newStudents' as const, label: 'Alumnos nuevos', total: t.newStudents.toLocaleString('es-UY') },
                  ...(agendaOn
                    ? [
                        { key: 'examsPassed' as const, label: 'Pruebas aprobadas', total: exams?.value ?? '—', detail: exams?.detail },
                        { key: 'noShows' as const, label: 'Faltas', total: t.noShows.toLocaleString('es-UY') }
                      ]
                    : []),
                  ...(paymentsOn ? [{ key: 'collected' as const, label: 'Cobrado', total: formatMoney(t.collected, settings.currency) }] : [])
                ]}
              />

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="gap-3">
                  <CardHeader>
                    <CardTitle>Clases por instructor</CardTitle>
                    <CardDescription>Clases con notas cargadas en {year}.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.byInstructor.length ? <RankingChart rows={data.byInstructor} /> : <NoData>No hay clases cargadas en {year}.</NoData>}
                  </CardContent>
                </Card>
                <Card className="gap-3">
                  <CardHeader>
                    <CardTitle>Clases por categoría</CardTitle>
                    <CardDescription>Cuántas fueron de cada libreta.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.byCategory.length ? (
                      <div className="grid items-center gap-6 sm:grid-cols-2">
                        <DonutChart data={data.byCategory.map((c) => ({ name: c.name, value: c.lessons }))} total={t.lessons} totalLabel="clases" />
                        <DonutLegend data={data.byCategory.map((c) => ({ name: c.name, value: c.lessons }))} />
                      </div>
                    ) : (
                      <NoData>No hay clases cargadas en {year}.</NoData>
                    )}
                  </CardContent>
                </Card>
              </div>

              {agendaOn && (
                <Card className="gap-3">
                  <CardHeader>
                    <CardTitle>Pruebas</CardTitle>
                    <CardDescription>{exams ? `${exams.detail} en ${year}.` : `Todavía no hay resultados cargados en ${year}.`}</CardDescription>
                  </CardHeader>
                  {exams && (
                    <CardContent>
                      <ExamsChart months={data.months} />
                    </CardContent>
                  )}
                </Card>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
