import * as React from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, XAxis, YAxis } from 'recharts'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { MONTHS } from '@shared/agenda'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/tooltip'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RollingNumber } from '@/components/ui/rolling-number'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'

// Piezas que comparten las pantallas de Estadísticas (mes, año y general).

/** Los colores de los gráficos, en orden (definidos en index.css). */
export const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']

/** 1 → "1 h", 1.5 → "1,5 h". */
export const hoursLabel = (h: number) => `${h.toLocaleString('es-UY', { maximumFractionDigits: 1 })} h`

/** "2026-11" → "noviembre 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

/** "2026-11" → "nov". Con año: "nov 26". */
export function shortMonth(month: string, withYear = false): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1].slice(0, 3)}${withYear ? ` ${String(y).slice(2)}` : ''}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** "3 de 4" y el porcentaje de aprobados; null si no hay resultados. */
export function passRate(passed: number, failed: number): { value: string; detail: string } | null {
  const total = passed + failed
  if (!total) return null
  return { value: `${passed} de ${total}`, detail: `${Math.round((passed / total) * 100)}% aprobó` }
}

/** Mensaje para un gráfico sin datos. */
export function NoData({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
}

/** Tarjeta con un número grande. */
export function Stat({ label, value, detail, icon: Icon }: { label: string; value: React.ReactNode; detail?: React.ReactNode; icon?: React.ElementType }) {
  return (
    <Card className="gap-1 py-5">
      <CardHeader className="px-5">
        <CardDescription className="flex items-center gap-1.5">
          {Icon && <Icon className="size-3.5" />}
          {label}
        </CardDescription>
        <CardTitle className="text-2xl tabular-nums">{typeof value === 'string' || typeof value === 'number' ? <RollingNumber value={value} /> : value}</CardTitle>
        {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
      </CardHeader>
    </Card>
  )
}

/** Fila de tarjetas: se reparten en una fila según cuántas haya (depende de los módulos). */
export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-4">{children}</div>
}

/** ‹ período › con "Hoy" para volver al actual. */
export function PeriodNav({
  label,
  onPrev,
  onNext,
  canPrev = true,
  canNext,
  onCurrent,
  currentLabel,
  unit
}: {
  label: string
  onPrev: () => void
  onNext: () => void
  canPrev?: boolean
  canNext: boolean
  /** Si está, aparece el botón para volver al período actual. */
  onCurrent?: () => void
  currentLabel: string
  /** "Mes" o "Año", para los textos de ayuda. */
  unit: string
}) {
  return (
    <div className="flex items-center gap-1">
      <Hint label={`${unit} anterior`}>
        <span className="inline-flex">
          <Button variant="ghost" size="icon" disabled={!canPrev} onClick={onPrev} aria-label={`${unit} anterior`}>
            <ChevronLeftIcon />
          </Button>
        </span>
      </Hint>
      <span className="w-36 text-center text-sm font-medium capitalize tabular-nums">{label}</span>
      <Hint label={`${unit} siguiente`}>
        <span className="inline-flex">
          <Button variant="ghost" size="icon" disabled={!canNext} onClick={onNext} aria-label={`${unit} siguiente`}>
            <ChevronRightIcon />
          </Button>
        </span>
      </Hint>
      {onCurrent && (
        <Button variant="outline" size="sm" className="ml-1" onClick={onCurrent}>
          {currentLabel}
        </Button>
      )}
    </div>
  )
}

/**
 * Barras horizontales con el nombre a la izquierda (instructores, categorías).
 * El alto crece con la cantidad de filas.
 */
export function RankingChart<T extends { name: string }>({ rows, valueKey = 'lessons' as keyof T & string, label = 'Clases', format }: { rows: T[]; valueKey?: keyof T & string; label?: string; format?: (v: number) => string }) {
  const config = { [valueKey]: { label, color: 'var(--chart-1)' } } satisfies ChartConfig
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(rows.length * 44, 88) }}>
      <BarChart data={rows as Record<string, unknown>[]} layout="vertical" margin={{ left: 0, right: 40 }}>
        <XAxis type="number" dataKey={valueKey as string} hide />
        <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={110} tickMargin={6} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent valueFormatter={format} />} />
        <Bar
          dataKey={valueKey as string}
          fill={`var(--color-${valueKey})`}
          radius={4}
          maxBarSize={28}
          label={{ position: 'right', className: 'fill-foreground text-xs tabular-nums', formatter: (v: unknown) => (format ? format(Number(v)) : String(v)) }}
        />
      </BarChart>
    </ChartContainer>
  )
}

/** Torta con agujero y el total en el medio (alumnos activos/finalizados, categorías). */
export function DonutChart({ data, total, totalLabel, className }: { data: { name: string; value: number }[]; total: number; totalLabel: string; className?: string }) {
  const config: ChartConfig = Object.fromEntries(data.map((d, i) => [d.name, { label: d.name, color: CHART_COLORS[i % CHART_COLORS.length] }]))
  // las porciones en cero no se dibujan (dejarían una rayita); cada una conserva su color
  const slices = data.map((d, i) => ({ ...d, fill: CHART_COLORS[i % CHART_COLORS.length] })).filter((d) => d.value > 0)
  return (
    <ChartContainer config={config} className={cn('aspect-auto h-56 w-full', className)}>
      <PieChart>
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="name" />} />
        <Pie data={slices} dataKey="value" nameKey="name" innerRadius="58%" strokeWidth={slices.length > 1 ? 4 : 0} stroke="var(--card)">
          {slices.map((d) => (
            <Cell key={d.name} fill={d.fill} />
          ))}
          <Label
            content={({ viewBox }) => {
              if (!viewBox || !('cx' in viewBox)) return null
              const { cx, cy } = viewBox as { cx: number; cy: number }
              return (
                <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
                  <tspan x={cx} y={cy - 4} className="fill-foreground text-2xl font-semibold tabular-nums">
                    {total.toLocaleString('es-UY')}
                  </tspan>
                  <tspan x={cx} y={cy + 18} className="fill-muted-foreground text-xs">
                    {totalLabel}
                  </tspan>
                </text>
              )
            }}
          />
        </Pie>
      </PieChart>
    </ChartContainer>
  )
}

/** Leyenda de una torta: color, nombre y número. */
export function DonutLegend({ data }: { data: { name: string; value: number }[] }) {
  const total = data.reduce((a, d) => a + d.value, 0)
  return (
    <div className="flex flex-col gap-2">
      {data.map((d, i) => (
        <div key={d.name} className="flex items-center gap-2 text-sm">
          <span className="size-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
          <span className="flex-1 truncate">{d.name}</span>
          <span className="font-medium tabular-nums">{d.value}</span>
          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{total ? `${Math.round((d.value / total) * 100)}%` : ''}</span>
        </div>
      ))}
    </div>
  )
}

/** Barras verticales simples (una serie), con cuadrícula y eje X. */
export function ColumnChart<T extends Record<string, unknown>>({
  data,
  xKey,
  yKey,
  label,
  color = 'var(--chart-1)',
  tickFormatter,
  labelFormatter,
  valueFormatter,
  className
}: {
  data: T[]
  xKey: keyof T & string
  yKey: keyof T & string
  label: string
  color?: string
  tickFormatter?: (v: string) => string
  labelFormatter?: (v: string) => React.ReactNode
  valueFormatter?: (v: number) => string
  className?: string
}) {
  const config = { [yKey]: { label, color } } satisfies ChartConfig
  return (
    <ChartContainer config={config} className={cn('aspect-auto h-60 w-full', className)}>
      <BarChart data={data as Record<string, unknown>[]} margin={{ left: 4, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={xKey as string} tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} tickFormatter={tickFormatter} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={valueFormatter ? 64 : 28} tickFormatter={valueFormatter} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent labelFormatter={(l) => (labelFormatter ? labelFormatter(String(l)) : l)} valueFormatter={valueFormatter} />}
        />
        <Bar dataKey={yKey as string} fill={`var(--color-${yKey})`} radius={4} maxBarSize={40} />
      </BarChart>
    </ChartContainer>
  )
}
