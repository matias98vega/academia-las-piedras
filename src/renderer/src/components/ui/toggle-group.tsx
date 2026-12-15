import * as React from 'react'
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { SlidingIndicator, useSlidingIndicator } from '@/components/ui/sliding-indicator'

// Toggle y ToggleGroup de shadcn/ui: botones de "elegí una opción" que se manejan con flechas.

const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap outline-none transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:bg-muted hover:text-muted-foreground active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'border border-input bg-transparent shadow-xs hover:bg-accent hover:text-accent-foreground'
      },
      size: {
        default: 'h-9 min-w-9 px-3',
        sm: 'h-8 min-w-8 px-2.5',
        lg: 'h-12 min-w-12 px-4'
      }
    },
    defaultVariants: { variant: 'default', size: 'default' }
  }
)

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants>>({ size: 'default', variant: 'default' })

function ToggleGroup({
  className,
  variant,
  size,
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & VariantProps<typeof toggleVariants>) {
  // con una sola opción elegible, el fondo de la elegida se desliza de una a otra
  const { ref, box } = useSlidingIndicator<HTMLDivElement>(':scope > [data-slot=toggle-group-item][data-state=on]', ':scope > [data-slot=toggle-group-item]', props.type === 'single')
  const primary = !!box?.el.className.includes('data-[state=on]:bg-primary')
  return (
    <ToggleGroupPrimitive.Root
      ref={ref}
      data-slot="toggle-group"
      data-variant={variant}
      data-sliding={box ? '' : undefined}
      className={cn('group/toggle-group relative flex w-fit items-center gap-2', className)}
      {...props}
    >
      <SlidingIndicator box={box} className={cn('rounded-md', primary ? 'bg-primary shadow-xs' : 'bg-accent')} />
      <ToggleGroupContext.Provider value={{ variant, size }}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({ className, children, variant, size, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(toggleVariants({ variant: context.variant || variant, size: context.size || size }), className)}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

/** Contador chiquito al lado del nombre de una opción (ej. "Egresos 12"). */
function ToggleCount({ value }: { value: number }) {
  return (
    <span className="min-w-5 rounded-full bg-foreground/8 px-1.5 text-center text-[11px] leading-[18px] font-medium tabular-nums text-muted-foreground transition-colors duration-250 in-data-[state=on]:bg-primary-foreground/20 in-data-[state=on]:text-current">
      {value}
    </span>
  )
}

export { ToggleGroup, ToggleGroupItem, ToggleCount, toggleVariants }

/** Opción elegida bien marcada (relleno del color principal), para grupos de "una de dos". */
export const TOGGLE_ON_PRIMARY =
  'data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground'
