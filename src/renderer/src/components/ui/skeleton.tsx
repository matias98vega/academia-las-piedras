import * as React from 'react'
import { cn } from '@/lib/utils'

// Skeleton de shadcn/ui: la forma de lo que se está cargando.
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" className={cn('animate-pulse rounded-md bg-accent', className)} {...props} />
}

export { Skeleton }
