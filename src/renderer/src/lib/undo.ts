import { toast } from 'sonner'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'

/**
 * Aviso después de borrar algo, con un botón "Deshacer" que lo vuelve a poner.
 * Se puede deshacer mientras no se haya hecho otro cambio después (lo controla el proceso principal).
 * Al deshacer, todas las pantallas vuelven a cargar sus datos solas.
 */
export function notifyDeleted(message: string, onUndone?: () => void): void {
  toast.success(message, {
    duration: 8000,
    action: {
      label: 'Deshacer',
      onClick: async () => {
        try {
          await api.undo()
          toast.success('Listo, se deshizo')
          onUndone?.()
        } catch (e) {
          toast.error(errorMessage(e))
        }
      }
    }
  })
}
