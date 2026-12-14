// Contabilidad: egresos de la academia e ingresos que no son pagos de alumnos.
// Los pagos de alumnos (módulo Pagos) se suman solos como un ingreso más: "Cobros a alumnos".

export type EntryKind = 'income' | 'expense'

export const ENTRY_KIND_LABELS: Record<EntryKind, { singular: string; plural: string }> = {
  income: { singular: 'Ingreso', plural: 'Ingresos' },
  expense: { singular: 'Egreso', plural: 'Egresos' }
}

/** Nombre con el que aparecen los pagos de los alumnos entre los ingresos. */
export const STUDENT_PAYMENTS_LABEL = 'Cobros a alumnos'

export interface AccountingEntry {
  id: number
  kind: EntryKind
  date: string // YYYY-MM-DD
  amount: number
  categoryId: number | null
  /** Nombre del tipo (de la lista de egresos o de ingresos); "Sin tipo" si no tiene. */
  categoryName: string
  description: string
  /** Forma de pago (Efectivo, Transferencia…), como en los pagos de alumnos. */
  method: string
  note: string
}

export interface AccountingEntryInput {
  id?: number
  kind: EntryKind
  date: string
  amount: number
  categoryId: number | null
  description: string
  method: string
  note: string
}

export interface CategoryTotal {
  name: string
  total: number
}

export interface AccountingMonth {
  month: string // YYYY-MM
  income: number
  expense: number
  result: number
}

export interface AccountingReport {
  from: string
  to: string
  /** Pagos de alumnos en el período (0 si el módulo Pagos está apagado). */
  studentPayments: number
  /** Los demás ingresos, cargados en Contabilidad. */
  otherIncome: number
  income: number
  expense: number
  result: number
  /** De mayor a menor; los cobros a alumnos van como un tipo más. */
  incomeByCategory: CategoryTotal[]
  expenseByCategory: CategoryTotal[]
  /** Los 12 meses que terminan en el mes de `to`, para el gráfico. */
  months: AccountingMonth[]
  /** Movimientos cargados del período, del más nuevo al más viejo. */
  entries: AccountingEntry[]
}

/** Los 12 meses que terminan en el mes dado ("2026-12" → "2026-01" … "2026-12"). */
export function lastTwelveMonths(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(y, m - 12 + i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
}
