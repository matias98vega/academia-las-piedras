import * as React from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ChartNoAxesCombinedIcon } from 'lucide-react'
import type { OverallSummary } from '@shared/types'
import { MONTHS } from '@shared/agenda'
import { formatDate } from '@shared/format'
import { formatMoney } from '@shared/message'
import { api } from '@/lib/api'
import { useApp } from '@/hooks/app-context'
import { useModuleEnabled } from '@/modules/enabled'
import { PageHeader } from '@/components/layout'
import { DonutChart, DonutLegend, hoursLabel, NoData, passRate, RankingChart, shiftMonth, shortMonth, Stat, StatGrid } from '@/components/stats'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** Clases mes a mes desde el principio (área con degradé). */
function LessonsTrend({ data }: { data: OverallSummary }) {
  const config = { lessons: { label: 'Clases', color: 'var(--chart-1)' } } satisfies ChartConfig
  // al menos un año hacia atrás: con pocos meses de datos, la curva se ve igual
  const months = React.useMemo(() => {
    const list = [...data.months]
    while (list.length < 12) list.unshift({ key: shiftMonth(list[0].key, -1), lessons: 0, hours: 0, newStudents: 0, examsPassed: 0, examsFailed: 0, noShows: 0, collected: 0 })
    return list
  }, [data.months])
  const manyYears = months.length > 12
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <AreaChart data={months} margin={{ left: 4, right: 12, top: 8 }}>
        <defs>
          <linearGradient id="fill-lessons" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-lessons)" stopOpacity={0.5} />
            <stop offset="95%" stopColor="var(--color-lessons)" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="key" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={(k: string) => shortMonth(k, manyYears)} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(l) => {
                const k = String(l)
                return <span className="capitalize">{`${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`}</span>
              }}
            />
          }
        />
        <Area dataKey="lessons" type="monotone" fill="url(#fill-lessons)" stroke="var(--color-lessons)" strokeWidth={2} />
      </AreaChart>
    </ChartContainer>
  )
}

/** Estadísticas → Resumen general: desde que se empezó a usar la app. */
export function StatsOverallPage() {
  const { settings, dataVersion } = useApp()
  const agendaOn = useModuleEnabled('agenda')
  const paymentsOn = useModuleEnabled('payments')
  const [data, setData] = React.useState<OverallSummary | null>(null)

  React.useEffect(() => {
    void api.overallSummary().then(setData)
  }, [dataVersion])

  const t = data?.totals
  const exams = t ? passRate(t.examsPassed, t.examsFailed) : null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        breadcrumb={[{ label: 'Estadísticas' }, { label: 'Resumen general' }]}
        title="Resumen general"
        description={data?.since ? `Todo lo cargado desde el ${formatDate(data.since)}.` : 'Todo lo cargado desde que se empezó a usar la app.'}
      />

      {data && t && !data.since && (
        <Card>
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia>
                <ChartNoAxesCombinedIcon />
              </EmptyMedia>
              <EmptyTitle>Todavía no hay datos</EmptyTitle>
              <EmptyDescription>Cuando cargues alumnos y clases, acá vas a ver cómo viene la academia.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      )}

      {data && t && data.since && (
        <div className="flex animate-fade flex-col gap-6">
          <StatGrid>
            <Stat label="Alumnos" value={data.students.total} detail={`${data.students.active} activos · ${data.students.finished} finalizados`} />
            <Stat label="Clases dadas" value={t.lessons.toLocaleString('es-UY')} detail={t.lessons ? hoursLabel(t.hours) : 'Ninguna cargada'} />
            {agendaOn && <Stat label="Pruebas aprobadas" value={exams?.value ?? '—'} detail={exams?.detail ?? 'Sin resultados cargados'} />}
            {agendaOn && (
              <Stat
                label="Hasta aprobar"
                value={data.avgLessonsToPass == null ? '—' : `${data.avgLessonsToPass.toLocaleString('es-UY', { maximumFractionDigits: 1 })} clases`}
                detail={data.avgLessonsToPass == null ? 'Nadie aprobó todavía' : 'En promedio, de esa categoría'}
              />
            )}
            {paymentsOn && <Stat label="Cobrado" value={formatMoney(t.collected, settings.currency)} detail="Suma de todos los pagos" />}
          </StatGrid>

          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Clases por mes</CardTitle>
              <CardDescription>Cómo fue cambiando la cantidad de clases cargadas.</CardDescription>
            </CardHeader>
            <CardContent>{t.lessons ? <LessonsTrend data={data} /> : <NoData>Todavía no hay clases cargadas.</NoData>}</CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Alumnos</CardTitle>
                <CardDescription>Los que siguen haciendo clases y los que ya terminaron.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid items-center gap-6 sm:grid-cols-2">
                  <DonutChart
                    data={[
                      { name: 'Activos', value: data.students.active },
                      { name: 'Finalizados', value: data.students.finished }
                    ]}
                    total={data.students.total}
                    totalLabel="alumnos"
                  />
                  <DonutLegend
                    data={[
                      { name: 'Activos', value: data.students.active },
                      { name: 'Finalizados', value: data.students.finished }
                    ]}
                  />
                </div>
              </CardContent>
            </Card>
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Alumnos por categoría</CardTitle>
                <CardDescription>Con clases contratadas o cargadas en cada una. Un alumno puede estar en más de una.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.byCategory.length ? <RankingChart rows={data.byCategory} valueKey="students" label="Alumnos" /> : <NoData>Todavía no hay clases contratadas.</NoData>}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Clases por instructor</CardTitle>
                <CardDescription>Todas las clases con notas cargadas.</CardDescription>
              </CardHeader>
              <CardContent>{data.byInstructor.length ? <RankingChart rows={data.byInstructor} /> : <NoData>Todavía no hay clases cargadas.</NoData>}</CardContent>
            </Card>
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Año por año</CardTitle>
                <CardDescription>Clases, alumnos nuevos, aprobados y lo cobrado cada año.</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Año</TableHead>
                      <TableHead className="text-right">Clases</TableHead>
                      <TableHead className="text-right">Nuevos</TableHead>
                      {agendaOn && <TableHead className="text-right">Aprobaron</TableHead>}
                      {paymentsOn && <TableHead className="text-right">Cobrado</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...data.years].reverse().map((y) => (
                      <TableRow key={y.key}>
                        <TableCell className="font-medium tabular-nums">{y.key}</TableCell>
                        <TableCell className="text-right tabular-nums">{y.lessons.toLocaleString('es-UY')}</TableCell>
                        <TableCell className="text-right tabular-nums">{y.newStudents}</TableCell>
                        {agendaOn && <TableCell className="text-right tabular-nums">{y.examsPassed}</TableCell>}
                        {paymentsOn && <TableCell className="text-right tabular-nums">{formatMoney(y.collected, settings.currency)}</TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
