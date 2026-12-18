import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DRAG_HANDLE_CLASS, DragHandleProvider, DragStrip, overlayClass, useDialogDrag, useDragHandleProps } from './dialog-drag'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogClose = DialogPrimitive.Close

type DialogContentProps = React.ComponentProps<typeof DialogPrimitive.Content> & {
  /** Se puede mover arrastrando el título (por defecto sí). */
  movable?: boolean
  /** La ✕ de arriba a la derecha (por defecto sí; no, cuando hay que elegir sí o sí un botón). */
  showCloseButton?: boolean
}

function DialogContent(props: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      {/* adentro del Portal: se desmonta al cerrar, así cada vez que se abre arranca centrado */}
      <DialogBody {...props} />
    </DialogPrimitive.Portal>
  )
}

function DialogBody({ className, children, movable = true, showCloseButton = true, ref, ...props }: DialogContentProps) {
  const { contentRef, handleProps, moved, dragging } = useDialogDrag(movable)
  const setRef = useMergedRef(contentRef, ref)
  return (
    <>
      <DialogPrimitive.Overlay className={cn('data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0', overlayClass(moved, dragging))} />
      <DialogPrimitive.Content
        ref={setRef}
        data-slot="dialog-content"
        className={cn(
          'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 overflow-x-hidden overflow-y-auto rounded-lg border p-6 shadow-lg duration-200 sm:max-w-lg',
          className
        )}
        {...props}
      >
        <DragHandleProvider value={handleProps}>
          <DragStrip />
          {children}
        </DragHandleProvider>
        {showCloseButton && (
          <DialogPrimitive.Close className="ring-offset-background focus:ring-ring absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden [&_svg]:size-4">
            <XIcon />
            <span className="sr-only">Cerrar</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </>
  )
}

/** Une la ref interna (para mover el cuadro) con la que pase quien usa el diálogo. */
export function useMergedRef<T>(own: React.RefObject<T | null>, other: React.Ref<T> | undefined) {
  return React.useCallback(
    (node: T | null) => {
      own.current = node
      if (typeof other === 'function') other(node)
      else if (other) (other as React.RefObject<T | null>).current = node
    },
    [own, other]
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  const handle = useDragHandleProps()
  return <div className={cn('flex flex-col gap-2 text-left', handle && DRAG_HANDLE_CLASS, className)} {...handle} {...props} />
}
function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
}
function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('text-lg leading-none font-semibold', className)} {...props} />
}
function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-muted-foreground text-sm', className)} {...props} />
}

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription }
