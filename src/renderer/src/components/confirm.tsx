import * as React from 'react'
import { useSticky } from '@/hooks/use-sticky'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'

export interface ConfirmOptions {
  title: string
  description?: React.ReactNode
  /** Texto del botón que confirma. Por defecto, "Eliminar". */
  action?: string
  /** Botón rojo (borrar). Por defecto, sí. */
  destructive?: boolean
}

/**
 * Cartel de confirmación antes de borrar algo importante.
 * Uso: const [confirm, confirmElement] = useConfirm(); if (await confirm({ title: '¿Borrar…?' })) …
 * y poner {confirmElement} en el JSX.
 */
export function useConfirm(): [(o: ConfirmOptions) => Promise<boolean>, React.ReactNode] {
  const [opts, setOpts] = React.useState<ConfirmOptions | null>(null)
  const resolver = React.useRef<((v: boolean) => void) | null>(null)
  const shown = useSticky(opts) // mientras se cierra sigue mostrando el mismo texto

  const confirm = React.useCallback((o: ConfirmOptions) => {
    setOpts(o)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const close = (value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setOpts(null)
  }

  const element = (
    <AlertDialog open={!!opts} onOpenChange={(o) => !o && close(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{shown?.title}</AlertDialogTitle>
          {shown?.description && <AlertDialogDescription>{shown.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>Volver</AlertDialogCancel>
          <AlertDialogAction destructive={shown?.destructive ?? true} onClick={() => close(true)}>
            {shown?.action ?? 'Eliminar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return [confirm, element]
}
