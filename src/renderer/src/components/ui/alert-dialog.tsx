import * as React from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { cn } from '@/lib/utils'
import { buttonVariants } from './button'
import { DRAG_HANDLE_CLASS, DragHandleProvider, DragStrip, overlayClass, useDialogDrag, useDragHandleProps } from './dialog-drag'
import { useMergedRef } from './dialog'

const AlertDialog = AlertDialogPrimitive.Root
const AlertDialogTrigger = AlertDialogPrimitive.Trigger

type AlertDialogContentProps = React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  /** Se puede mover arrastrando el título (por defecto sí). */
  movable?: boolean
}

function AlertDialogContent(props: AlertDialogContentProps) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogBody {...props} />
    </AlertDialogPrimitive.Portal>
  )
}

function AlertDialogBody({ className, children, movable = true, ref, ...props }: AlertDialogContentProps) {
  const { contentRef, handleProps, moved, dragging } = useDialogDrag(movable)
  const setRef = useMergedRef(contentRef, ref)
  return (
    <>
      <AlertDialogPrimitive.Overlay className={cn('data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0', overlayClass(moved, dragging))} />
      <AlertDialogPrimitive.Content
        ref={setRef}
        className={cn(
          'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 sm:max-w-lg',
          className
        )}
        {...props}
      >
        <DragHandleProvider value={handleProps}>
          <DragStrip />
          {children}
        </DragHandleProvider>
      </AlertDialogPrimitive.Content>
    </>
  )
}
function AlertDialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  const handle = useDragHandleProps()
  return <div className={cn('flex flex-col gap-2 text-left', handle && DRAG_HANDLE_CLASS, className)} {...handle} {...props} />
}
function AlertDialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
}
function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return <AlertDialogPrimitive.Title className={cn('text-lg font-semibold', className)} {...props} />
}
function AlertDialogDescription({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return <AlertDialogPrimitive.Description className={cn('text-muted-foreground text-sm', className)} {...props} />
}
function AlertDialogAction({ className, destructive, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Action> & { destructive?: boolean }) {
  return <AlertDialogPrimitive.Action className={cn(buttonVariants({ variant: destructive ? 'destructive' : 'default' }), className)} {...props} />
}
function AlertDialogCancel({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Cancel>) {
  return <AlertDialogPrimitive.Cancel className={cn(buttonVariants({ variant: 'outline' }), className)} {...props} />
}

export {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel
}
