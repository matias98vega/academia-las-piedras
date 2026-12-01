import * as React from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '@/lib/utils'
import { Kbd } from '@/components/ui/kbd'

const TooltipProvider = TooltipPrimitive.Provider
const Tooltip = TooltipPrimitive.Root

/**
 * Como el de Radix, pero al recibir el foco solo abre si se llegó con el teclado (Tab).
 * Si no, al volver a la ventana el último botón clickeado recupera el foco y su tooltip
 * aparece solo.
 */
function TooltipTrigger({ onFocus, ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return (
    <TooltipPrimitive.Trigger
      onFocus={(e) => {
        onFocus?.(e)
        if (!e.currentTarget.matches(':focus-visible')) e.preventDefault()
      }}
      {...props}
    />
  )
}

function TooltipContent({ className, sideOffset = 6, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'bg-primary text-primary-foreground origin-(--radix-tooltip-content-transform-origin) data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-[0.97] data-[state=delayed-open]:duration-100 z-50 rounded-md px-2.5 py-1.5 text-xs',
          className
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}


/**
 * Texto que aparece al pasar el mouse. Para botones de solo ícono y para aclarar
 * cosas que no se entienden a simple vista. `shortcut` agrega el atajo de teclado.
 */
function Hint({
  label,
  shortcut,
  side = 'top',
  open,
  children
}: {
  label: React.ReactNode
  shortcut?: string
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>['side']
  /** Para ocultarlo a la fuerza (ej. mientras se arrastra); sin pasarlo, se maneja solo. */
  open?: boolean
  children: React.ReactElement
}) {
  return (
    <Tooltip open={open}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} className="max-w-72">
        {label}
        {shortcut && <Kbd className="ml-2">{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

/** Clase para un texto que tiene explicación al pasar el mouse (subrayado punteado). */
const hintText = 'cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-4'

export { Hint, hintText, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
