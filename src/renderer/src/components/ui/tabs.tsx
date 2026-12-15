import * as React from 'react'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { cn } from '@/lib/utils'
import { SlidingIndicator, useSlidingIndicator } from '@/components/ui/sliding-indicator'

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root className={cn('flex flex-col gap-2', className)} {...props} />
}
function TabsList({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  // la pestaña elegida se marca con una pastilla que se desliza
  const { ref, box } = useSlidingIndicator<HTMLDivElement>(':scope > [role=tab][data-state=active]', ':scope > [role=tab]')
  return (
    <TabsPrimitive.List
      ref={ref}
      data-sliding={box ? '' : undefined}
      className={cn('bg-muted text-muted-foreground relative inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]', className)}
      {...props}
    >
      <SlidingIndicator box={box} className="rounded-md border border-transparent bg-background shadow-sm dark:border-input dark:bg-input/30" />
      {children}
    </TabsPrimitive.List>
  )
}
function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "data-[state=active]:bg-background dark:data-[state=active]:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 text-foreground dark:text-muted-foreground inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}
function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('flex-1 outline-none data-[state=active]:animate-fade', className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
