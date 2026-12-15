// Contabilidad: egresos de la academia e ingresos que no son pagos de alumnos.
// Los pagos de alumnos (módulo Pagos) se suman solos como un ingreso más: "Cobros a alumnos".
// Los depósitos (plata que pasa de un medio a otro, ej. efectivo al banco) y los retiros de los
// socios se registran acá también, pero no son ingresos ni egresos: no cambian el resultado.

import { METHOD_KINDS, type MethodKind } from './types'

export type EntryKind = 'income' | 'expense' | 'deposit' | 'withdrawal'

export const ENTRY_KIND_LABELS: Record<EntryKind, { singular: string; plural: string }> = {
  income: { singular: 'Ingreso', plural: 'Ingresos' },
  expense: { singular: 'Egreso', plural: 'Egresos' },
  deposit: { singular: 'Depósito', plural: 'Depósitos' },
  withdrawal: { singular: 'Retiro', plural: 'Retiros' }
}

/** Nombre de la categoría de los pagos que no tienen una. */
export const NO_CATEGORY_LABEL = 'Sin categoría'

/** Nombre con el que aparecen los pagos de los alumnos entre los ingresos. */
export const STUDENT_PAYMENTS_LABEL = 'Cobros a alumnos'

export interface AccountingEntry {
  id: number
  kind: EntryKind
  date: string // YYYY-MM-DD
  amount: number
  categoryId: number | null
  /** Nombre del tipo (de la lista de egresos o de ingresos), o del socio en un retiro; "Sin tipo" si no tiene. */
  categoryName: string
  description: string
  /** Medio de pago (Efectivo, BBVA…), como en los pagos de alumnos. En un depósito, de dónde sale. */
  method: string
  /** Cómo se pagó con ese medio (contado, débito…). */
  methodKind: MethodKind
  /** Solo depósitos: a qué medio va (ej. el banco). */
  toMethod: string
  /** Nº de factura (ingresos y egresos). */
  invoice: string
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
  methodKind?: MethodKind
  toMethod?: string
  invoice?: string
  note: string
}

/** Un pago de alumno, como se lista en la contabilidad. */
export interface AccountingPayment {
  id: number
  date: string
  studentCi: string
  studentName: string
  /** Nº del alumno en las planillas ('' si no tiene). */
  fileNumber: string
  categoryName: string
  /** El último paquete que contrató en esa categoría hasta la fecha del pago, o el primero si pagó antes (ej. "Paquete 10 clases" o "10 clases"). */
  packageLabel: string
  amount: number
  method: string
  methodKind: MethodKind
  voucher: string
  invoice: string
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
  /** Retiros de los socios en el período (no cuentan como egreso). */
  withdrawals: number
  /** Pagos de alumnos del período, del más viejo al más nuevo (vacío si el módulo Pagos está apagado). */
  payments: AccountingPayment[]
  /** Categorías de los cursos en el orden de Configuración, para las columnas (auto, moto…). */
  categoryOrder: string[]
  /** Para qué tipos sirve cada medio de pago (contado, transferencia…), por nombre. */
  methodKinds: Record<string, MethodKind[]>
  /** Medios de pago en el orden de Configuración. */
  methodOrder: string[]
}

/** Cuánto entró y salió por un medio de pago. */
export interface MethodTotals {
  method: string
  /** Cobros a alumnos por categoría del curso. */
  students: Record<string, number>
  otherIncome: number
  income: number
  expense: number
  /** Depósitos: lo que entró a este medio desde otro, y lo que salió hacia otro. */
  depositsIn: number
  depositsOut: number
  withdrawals: number
  /** Cómo cambió lo que hay en este medio: entradas menos salidas. */
  net: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Totales por medio de pago, en el orden de Configuración (los que no están en la lista, al final). */
export function totalsByMethod(r: Pick<AccountingReport, 'payments' | 'entries' | 'methodOrder'>): MethodTotals[] {
  const map = new Map<string, MethodTotals>()
  const get = (method: string) => {
    const key = method || 'Sin medio'
    let t = map.get(key)
    if (!t) {
      t = { method: key, students: {}, otherIncome: 0, income: 0, expense: 0, depositsIn: 0, depositsOut: 0, withdrawals: 0, net: 0 }
      map.set(key, t)
    }
    return t
  }
  for (const p of r.payments) {
    const t = get(p.method)
    t.students[p.categoryName] = (t.students[p.categoryName] ?? 0) + p.amount
    t.income += p.amount
  }
  for (const e of r.entries) {
    if (e.kind === 'income') {
      const t = get(e.method)
      t.otherIncome += e.amount
      t.income += e.amount
    } else if (e.kind === 'expense') get(e.method).expense += e.amount
    else if (e.kind === 'withdrawal') get(e.method).withdrawals += e.amount
    else {
      get(e.method).depositsOut += e.amount
      get(e.toMethod).depositsIn += e.amount
    }
  }
  const out = [...map.values()].map((t) => {
    for (const k of Object.keys(t.students)) t.students[k] = round2(t.students[k])
    return {
      ...t,
      otherIncome: round2(t.otherIncome),
      income: round2(t.income),
      expense: round2(t.expense),
      depositsIn: round2(t.depositsIn),
      depositsOut: round2(t.depositsOut),
      withdrawals: round2(t.withdrawals),
      net: round2(t.income - t.expense + t.depositsIn - t.depositsOut - t.withdrawals)
    }
  })
  const pos = (m: string) => {
    const i = r.methodOrder.indexOf(m)
    return i < 0 ? r.methodOrder.length : i
  }
  return out.sort((a, b) => pos(a.method) - pos(b.method) || a.method.localeCompare(b.method))
}

/** Categorías de los cobros del período, en el orden de Configuración. */
export function paymentCategories(r: Pick<AccountingReport, 'payments' | 'categoryOrder'>): string[] {
  const used = [...new Set(r.payments.map((p) => p.categoryName))]
  const pos = (c: string) => {
    const i = r.categoryOrder.indexOf(c)
    return i < 0 ? r.categoryOrder.length : i
  }
  return used.sort((a, b) => pos(a) - pos(b) || a.localeCompare(b))
}

/** Una tabla medio de pago × mes (YYYY-MM), con la suma de lo que se le pase. */
export function methodByMonth(items: { date: string; method: string; amount: number }[], methodOrder: string[]): { method: string; months: Record<string, number>; total: number }[] {
  const map = new Map<string, Record<string, number>>()
  for (const it of items) {
    const key = it.method || 'Sin medio'
    const row = map.get(key) ?? {}
    const m = it.date.slice(0, 7)
    row[m] = round2((row[m] ?? 0) + it.amount)
    map.set(key, row)
  }
  const pos = (m: string) => {
    const i = methodOrder.indexOf(m)
    return i < 0 ? methodOrder.length : i
  }
  return [...map]
    .map(([method, months]) => ({ method, months, total: round2(Object.values(months).reduce((a, b) => a + b, 0)) }))
    .sort((a, b) => pos(a.method) - pos(b.method) || a.method.localeCompare(b.method))
}

/** Cuánto entró y salió por cada tipo (contado, débito, crédito, transferencia), como la columna de las planillas. */
export function totalsByKind(r: Pick<AccountingReport, 'payments' | 'entries'>): { kind: MethodKind; income: number; expense: number }[] {
  const map = new Map<MethodKind, { income: number; expense: number }>()
  const add = (kind: MethodKind, field: 'income' | 'expense', amount: number) => {
    const t = map.get(kind) ?? { income: 0, expense: 0 }
    t[field] += amount
    map.set(kind, t)
  }
  for (const p of r.payments) add(p.methodKind, 'income', p.amount)
  for (const e of r.entries) if (e.kind === 'income' || e.kind === 'expense') add(e.methodKind, e.kind, e.amount)
  return METHOD_KINDS.filter((k) => map.has(k)).map((kind) => ({ kind, income: round2(map.get(kind)!.income), expense: round2(map.get(kind)!.expense) }))
}

/** Los 12 meses que terminan en el mes dado ("2026-12" → "2026-01" … "2026-12"). */
export function lastTwelveMonths(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(y, m - 12 + i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
}
