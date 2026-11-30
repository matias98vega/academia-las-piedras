import * as React from 'react'
import { cn } from '@/lib/utils'

// Kbd de shadcn/ui: una tecla o atajo ("Ctrl+B"). Dentro de un tooltip toma sus colores.
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none',
        '[[data-slot=tooltip-content]_&]:bg-primary-foreground/15 [[data-slot=tooltip-content]_&]:text-primary-foreground',
        className
      )}
      {...props}
    />
  )
}

export { Kbd }
