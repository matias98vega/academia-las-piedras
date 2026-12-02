import { toast } from 'sonner'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/utils'

/**
 * Aviso después de borrar algo, con un botón "Deshacer" que lo vuelve a poner.
 * Se puede deshacer mientras no se haya hecho otro cambio después (lo controla el proceso principal).
 * Al deshacer, todas las pantallas vuelven a cargar sus datos solas.
 */
export function notifyDeleted(message: string, onUndone?: () => void, description?: string): void {
  toast.success(message, {
    description,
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

/** Lo mismo para un cambio que no es un borrado (cancelar un turno, cargar un resultado…). */
export const notifyWithUndo = notifyDeleted

/** Confirmación antes de cancelar un turno. */
export function cancelConfirmOptions(a: { kind: string; studentName: string; date: string; start: string }) {
  const [, m, d] = a.date.split('-')
  const exam = a.kind === 'exam'
  return {
    title: `¿Cancelar ${exam ? 'la prueba' : 'el turno'} de ${a.studentName}?`,
    description: `El ${d}/${m} a las ${a.start}. Queda en la agenda como ${exam ? 'cancelada' : 'cancelado'} y se puede reactivar.`,
    action: exam ? 'Cancelar prueba' : 'Cancelar turno',
    destructive: true
  }
}

/** Aviso después de cambiar el estado de un turno. */
export function statusChangedMessage(a: { kind: string; status: string }, status: string): string {
  const exam = a.kind === 'exam'
  if (status === 'cancelled') return exam ? 'Prueba cancelada' : 'Turno cancelado'
  if (a.status === 'no_show') return 'Se quitó la falta'
  return exam ? 'Prueba reactivada' : 'Turno reactivado'
}
