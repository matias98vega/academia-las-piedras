import * as React from 'react'
import * as RechartsPrimitive from 'recharts'
import { cn } from '@/lib/utils'

// Chart de shadcn/ui: envuelve los gráficos de recharts con los colores del tema,
// el tooltip y la leyenda con el mismo estilo que el resto de la app.

export type ChartConfig = Record<string, { label?: React.ReactNode; icon?: React.ComponentType; color?: string }>

const ChartContext = React.createContext<{ config: ChartConfig } | null>(null)

function useChart() {
  const context = React.useContext(ChartContext)
  if (!context) throw new Error('useChart va dentro de <ChartContainer />')
  return context
}

function ChartContainer({
  id,
  className,
  children,
  config,
  ...props
}: React.ComponentProps<'div'> & {
  config: ChartConfig
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>['children']
}) {
  const uniqueId = React.useId()
  const chartId = `chart-${id || uniqueId.replace(/:/g, '')}`
  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          "flex aspect-video justify-center text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-layer]:outline-hidden [&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-radial-bar-background-sector]:fill-muted [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border [&_.recharts-sector]:outline-hidden [&_.recharts-sector[stroke='#fff']]:stroke-transparent [&_.recharts-surface]:outline-hidden",
          className
        )}
        {...props}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer>{children}</RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  )
}

/** Define --color-<clave> para cada serie, así los gráficos usan var(--color-clases). */
function ChartStyle({ id, config }: { id: string; config: ChartConfig }) {
  const colors = Object.entries(config).filter(([, c]) => c.color)
  if (!colors.length) return null
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `[data-chart=${id}] {\n${colors.map(([key, c]) => `  --color-${key}: ${c.color};`).join('\n')}\n}`
      }}
    />
  )
}

const ChartTooltip = RechartsPrimitive.Tooltip

interface TooltipItem {
  name?: string | number
  dataKey?: string | number
  value?: number | string | (number | string)[]
  color?: string
  payload?: Record<string, unknown> & { fill?: string }
}

function ChartTooltipContent({
  active,
  payload,
  label,
  className,
  hideLabel = false,
  labelFormatter,
  valueFormatter,
  nameKey
}: {
  active?: boolean
  payload?: readonly TooltipItem[]
  label?: React.ReactNode
  className?: string
  hideLabel?: boolean
  labelFormatter?: (label: React.ReactNode, payload: readonly TooltipItem[]) => React.ReactNode
  valueFormatter?: (value: number, key: string) => React.ReactNode
  nameKey?: string
}) {
  const { config } = useChart()
  if (!active || !payload?.length) return null
  return (
    <div className={cn('grid min-w-32 items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl', className)}>
      {!hideLabel && <div className="font-medium">{labelFormatter ? labelFormatter(label, payload) : label}</div>}
      <div className="grid gap-1.5">
        {payload.map((item, i) => {
          const key = String((nameKey && item.payload?.[nameKey]) ?? item.dataKey ?? item.name ?? 'value')
          const itemConfig = config[key] ?? config[String(item.dataKey)]
          const color = item.payload?.fill ?? item.color
          const value = Number(item.value)
          return (
            <div key={i} className="flex w-full items-center gap-2">
              <div className="size-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} />
              <span className="flex-1 text-muted-foreground">{itemConfig?.label ?? item.name}</span>
              <span className="font-mono font-medium text-foreground tabular-nums">{valueFormatter ? valueFormatter(value, String(item.dataKey)) : value.toLocaleString('es-UY')}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const ChartLegend = RechartsPrimitive.Legend

function ChartLegendContent({ className, payload, nameKey }: { className?: string; payload?: readonly { value?: unknown; dataKey?: unknown; color?: string; payload?: Record<string, unknown> }[]; nameKey?: string }) {
  const { config } = useChart()
  if (!payload?.length) return null
  return (
    <div className={cn('flex items-center justify-center gap-4 pt-3', className)}>
      {payload.map((item, i) => {
        const key = String((nameKey && item.payload?.[nameKey]) ?? item.dataKey ?? item.value ?? 'value')
        return (
          <div key={i} className="flex items-center gap-1.5 text-muted-foreground">
            <div className="size-2 shrink-0 rounded-[2px]" style={{ backgroundColor: item.color }} />
            {config[key]?.label ?? String(item.value)}
          </div>
        )
      })}
    </div>
  )
}

export { ChartContainer, ChartLegend, ChartLegendContent, ChartStyle, ChartTooltip, ChartTooltipContent }
