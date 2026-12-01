import type { Appointment, DebtRow, InstructorAbsence, PendingSend, PermitAlert } from './types'
import type { WaitingCourse } from './agenda'

/**
 * Todo lo que quedó pendiente, para la pantalla "Para hacer" (y su contador en el menú).
 * Lo arma `Repo.todoList`; las listas de los módulos apagados vienen vacías.
 */
export interface TodoList {
  /** Clases agendadas que caen en una ausencia del instructor. */
  reschedule: { appointment: Appointment; absence: InstructorAbsence }[]
  /** Pruebas que ya pasaron y no tienen el resultado cargado. */
  examResults: Appointment[]
  /** Recordatorios sin mandar: lo de hoy que todavía no empezó y lo del próximo día hábil. */
  reminders: Appointment[]
  /** Avisos de permiso: por vencer sin aviso, o ya vencidos. */
  permits: PermitAlert[]
  /** Resúmenes de clase sin mandar al alumno. */
  lessonSends: PendingSend[]
  /** Turnos de las próximas 2 semanas sin la confirmación por WhatsApp (que no están en recordatorios). */
  confirmations: Appointment[]
  /** Pruebas aprobadas sin la felicitación. */
  congrats: Appointment[]
  /** Alumnos que deben y no se les recordó el pago en la última semana. */
  debts: DebtRow[]
  /** Alumnos con clases contratadas y nada agendado. */
  waiting: WaitingCourse[]
}

/** Cuántas cosas hay para hacer (el número del menú). */
export function todoCount(t: TodoList): number {
  return (
    t.reschedule.length +
    t.examResults.length +
    t.reminders.length +
    t.permits.length +
    t.lessonSends.length +
    t.confirmations.length +
    t.congrats.length +
    t.debts.length +
    t.waiting.length
  )
}

/** Días sin recordar un pago antes de volver a sugerirlo. */
export const DEBT_REMIND_EVERY_DAYS = 7
/** Ventana de confirmaciones y felicitaciones que se muestran. */
export const CONFIRM_AHEAD_DAYS = 14
export const CONGRATS_WITHIN_DAYS = 60
