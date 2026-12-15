import { METHOD_KIND_LABELS } from './types'
import { formatCi } from './format'
import { methodByMonth, paymentCategories, totalsByKind, totalsByMethod, type AccountingEntry, type AccountingReport } from './accounting'
import { accountingPeriodLabel, type AccountingSheet } from './accounting-sheet'

/**
 * El informe contable en Excel, para que la contadora trabaje los números: una hoja de resumen y una
 * por cada lista (cobros, egresos, otros ingresos, depósitos y retiros). Los importes van como
 * números y las fechas como fechas, así se pueden sumar y filtrar. El .xlsx lo escribe src/main/xlsx.ts.
 */

export type XlsxStyle = 'text' | 'title' | 'header' | 'money' | 'total' | 'totalMoney' | 'date' | 'muted'
export type XlsxCell = string | number | null | { v: string | number | null; s?: XlsxStyle; date?: boolean }

export interface XlsxSheet {
  name: string
  /** Ancho de cada columna (en caracteres). */
  widths?: number[]
  rows: XlsxCell[][]
  /** Filas fijas arriba al hacer scroll. */
  freezeRows?: number
  /** Rango con filtro, ej. "A1:H40". */
  autoFilter?: string
}

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const h = (v: string): XlsxCell => ({ v, s: 'header' })
const m = (v: number): XlsxCell => ({ v: Math.round(v * 100) / 100, s: 'money' })
/** Importe que queda vacío si es 0 (como en las planillas). */
const mz = (v: number | undefined): XlsxCell => (v ? m(v) : null)
const t = (v: string): XlsxCell => ({ v, s: 'total' })
const tm = (v: number): XlsxCell => ({ v: Math.round(v * 100) / 100, s: 'totalMoney' })
const d = (iso: string): XlsxCell => ({ v: iso, date: true })

function columnLetter(i: number): string {
  let n = i + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

/** Una lista con encabezado, filtro y total al pie. */
function listSheet(name: string, header: string[], widths: number[], body: XlsxCell[][], total: number | null, intro?: string): XlsxSheet {
  const rows: XlsxCell[][] = []
  if (intro) rows.push([{ v: intro, s: 'muted' }], [])
  const headRow = rows.length + 1
  rows.push(header.map(h))
  rows.push(...body)
  if (total !== null && body.length) rows.push([t('Total'), ...header.slice(1, -1).map(() => t('')), tm(total)])
  return {
    name,
    widths,
    rows,
    freezeRows: headRow,
    autoFilter: body.length ? `A${headRow}:${columnLetter(header.length - 1)}${headRow + body.length}` : undefined
  }
}

export function accountingWorkbook(sheet: AccountingSheet): XlsxSheet[] {
  const r: AccountingReport = sheet.report
  const cats = paymentCategories(r)
  const methods = totalsByMethod(r)
  const kindsOf = (name: string) => (r.methodKinds[name] ?? []).filter((k) => k !== 'other').map((k) => METHOD_KIND_LABELS[k]).join(' / ')
  const byKind = (k: AccountingEntry['kind']) => r.entries.filter((e) => e.kind === k).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const expenses = byKind('expense')
  const incomes = byKind('income')
  const moves = [...byKind('deposit'), ...byKind('withdrawal')].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const hasMoves = moves.length > 0
  const catTotal = (c: string) => r.payments.filter((p) => p.categoryName === c).reduce((a, p) => a + p.amount, 0)
  const period = accountingPeriodLabel(sheet.unit, sheet.period)

  // ---------- Resumen ----------
  const summary: XlsxCell[][] = [
    [{ v: `${sheet.academy || 'Academia de manejo'} · Informe contable`, s: 'title' }],
    [{ v: period, s: 'title' }],
    [{ v: `Del ${fmt(r.from)} al ${fmt(r.to)} · generado el ${fmt(sheet.generatedOn)}`, s: 'muted' }],
    [],
    [h('Concepto'), h('Importe')],
    ...cats.map((c) => [`Cobros a alumnos · ${c}`, m(catTotal(c))]),
    ['Otros ingresos', m(r.otherIncome)],
    [t('Total ingresos'), tm(r.income)],
    ['Egresos', m(r.expense)],
    [t('Resultado (ingresos − egresos)'), tm(r.result)],
    ...(r.withdrawals ? [['Retiros de socios (no cuentan como egreso)', m(r.withdrawals)]] : []),
    ...(hasMoves && byKind('deposit').length ? [['Depósitos (pasan plata de un medio a otro)', m(byKind('deposit').reduce((a, e) => a + e.amount, 0))]] : [])
  ]

  if (sheet.unit === 'year') {
    const months = Array.from({ length: 12 }, (_, i) => `${sheet.period}-${String(i + 1).padStart(2, '0')}`)
    summary.push([], [{ v: 'Mes a mes', s: 'title' }])
    summary.push([h('Mes'), ...cats.map((c) => h(`Cobros ${c}`)), h('Otros ingresos'), h('Total ingresos'), h('Egresos'), h('Resultado'), ...(r.withdrawals ? [h('Retiros de socios')] : [])])
    for (const mo of months) {
      const pays = r.payments.filter((p) => p.date.startsWith(mo))
      const ents = r.entries.filter((e) => e.date.startsWith(mo))
      const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0)
      const other = sum(ents.filter((e) => e.kind === 'income'))
      const income = sum(pays) + other
      const expense = sum(ents.filter((e) => e.kind === 'expense'))
      summary.push([
        MONTHS[Number(mo.slice(5)) - 1],
        ...cats.map((c) => mz(sum(pays.filter((p) => p.categoryName === c)))),
        mz(other),
        mz(income),
        mz(expense),
        income || expense ? m(income - expense) : null,
        ...(r.withdrawals ? [mz(sum(ents.filter((e) => e.kind === 'withdrawal')))] : [])
      ])
    }
    summary.push([t('Total'), ...cats.map((c) => tm(catTotal(c))), tm(r.otherIncome), tm(r.income), tm(r.expense), tm(r.result), ...(r.withdrawals ? [tm(r.withdrawals)] : [])])
  }

  if (methods.length) {
    summary.push([], [{ v: 'Por medio de pago', s: 'title' }])
    summary.push([
      h('Medio'),
      h('Tipo'),
      ...cats.map((c) => h(`Cobros ${c}`)),
      h('Otros ingresos'),
      h('Total ingresos'),
      h('Egresos'),
      ...(hasMoves ? [h('Depósitos'), h('Retiros')] : []),
      h('Neto')
    ])
    for (const x of methods) {
      summary.push([
        x.method,
        kindsOf(x.method),
        ...cats.map((c) => mz(x.students[c])),
        mz(x.otherIncome),
        mz(x.income),
        mz(x.expense),
        ...(hasMoves ? [mz(x.depositsIn - x.depositsOut), mz(x.withdrawals)] : []),
        m(x.net)
      ])
    }
    summary.push([
      t('Total'),
      t(''),
      ...cats.map((c) => tm(catTotal(c))),
      tm(r.otherIncome),
      tm(r.income),
      tm(r.expense),
      ...(hasMoves ? [t(''), tm(r.withdrawals)] : []),
      tm(methods.reduce((a, x) => a + x.net, 0))
    ])
  }

  const kinds = totalsByKind(r)
  if (kinds.length) {
    summary.push([], [{ v: 'Por tipo de pago', s: 'title' }], [h('Tipo'), h('Ingresos'), h('Egresos')])
    for (const k of kinds) summary.push([METHOD_KIND_LABELS[k.kind], mz(k.income), mz(k.expense)])
    summary.push([t('Total'), tm(r.income), tm(r.expense)])
  }

  const typeRows = (heading: string, rows: { name: string; total: number }[], total: number) =>
    rows.length ? [[], [{ v: heading, s: 'title' }], [h('Tipo'), h('Importe')], ...rows.map((x) => [x.name, m(x.total)]), [t('Total'), tm(total)]] : []
  summary.push(...(typeRows('Egresos por tipo', r.expenseByCategory, r.expense) as XlsxCell[][]))
  summary.push(...(typeRows('Otros ingresos por tipo', r.incomeByCategory.filter((c) => incomes.some((e) => e.categoryName === c.name)), r.otherIncome) as XlsxCell[][]))

  const sheets: XlsxSheet[] = [{ name: 'Resumen', widths: [34, 16, ...cats.map(() => 16), 16, 16, 16, 16, 16, 16], rows: summary }]

  // ---------- año: cada categoría y los egresos por medio, mes a mes ----------
  if (sheet.unit === 'year') {
    const months = Array.from({ length: 12 }, (_, i) => `${sheet.period}-${String(i + 1).padStart(2, '0')}`)
    const rows: XlsxCell[][] = []
    const block = (heading: string, items: { date: string; method: string; amount: number }[]) => {
      if (!items.length) return
      const table = methodByMonth(items, r.methodOrder)
      if (rows.length) rows.push([])
      rows.push([{ v: heading, s: 'title' }])
      rows.push([h('Medio'), ...months.map((mo) => h(MONTHS[Number(mo.slice(5)) - 1])), h('Total')])
      for (const x of table) rows.push([x.method, ...months.map((mo) => mz(x.months[mo])), m(x.total)])
      rows.push([t('Total'), ...months.map((mo) => tm(table.reduce((a, x) => a + (x.months[mo] ?? 0), 0))), tm(table.reduce((a, x) => a + x.total, 0))])
    }
    for (const c of cats) block(`Cobros ${c}`, r.payments.filter((p) => p.categoryName === c))
    block('Otros ingresos', incomes)
    block('Egresos', expenses)
    if (rows.length) sheets.push({ name: 'Mensual por medio', widths: [20, ...months.map(() => 13), 15], rows })
  }

  // ---------- listas ----------
  if (r.payments.length || cats.length) {
    const header = ['Fecha', ...(sheet.showNumbers ? ['Nº'] : []), 'Alumno', 'Cédula', 'Categoría', 'Paquete', 'Medio', 'Tipo', 'Comprobante', 'Factura', 'Nota', 'Importe']
    const widths = [12, ...(sheet.showNumbers ? [7] : []), 28, 12, 12, 20, 16, 14, 13, 13, 24, 14]
    const body = r.payments.map((p): XlsxCell[] => [
      d(p.date),
      ...(sheet.showNumbers ? [p.fileNumber && /^\d+$/.test(p.fileNumber) ? Number(p.fileNumber) : p.fileNumber || null] : []),
      p.studentName,
      formatCi(p.studentCi),
      p.categoryName,
      p.packageLabel,
      p.method,
      METHOD_KIND_LABELS[p.methodKind],
      p.voucher,
      p.invoice,
      p.note,
      m(p.amount)
    ])
    sheets.push(listSheet('Cobros a alumnos', header, widths, body, r.studentPayments))
  }
  const entryBody = (list: AccountingEntry[]) => list.map((e): XlsxCell[] => [d(e.date), e.categoryName, e.description, e.invoice, e.method, METHOD_KIND_LABELS[e.methodKind], e.note, m(e.amount)])
  const entryHeader = ['Fecha', 'Tipo', 'Detalle', 'Factura', 'Medio', 'Tipo de pago', 'Observaciones', 'Importe']
  const entryWidths = [12, 26, 32, 13, 16, 14, 30, 14]
  sheets.push(listSheet('Egresos', entryHeader, entryWidths, entryBody(expenses), r.expense))
  if (incomes.length) sheets.push(listSheet('Otros ingresos', entryHeader, entryWidths, entryBody(incomes), r.otherIncome))
  if (hasMoves) {
    sheets.push(
      listSheet(
        'Depósitos y retiros',
        ['Fecha', 'Movimiento', 'Socio', 'De', 'A', 'Observaciones', 'Importe'],
        [12, 12, 18, 16, 16, 30, 14],
        moves.map((e): XlsxCell[] => [
          d(e.date),
          e.kind === 'deposit' ? 'Depósito' : 'Retiro',
          e.kind === 'withdrawal' ? e.categoryName : '',
          e.method,
          e.kind === 'deposit' ? e.toMethod : '',
          e.note || e.description,
          m(e.amount)
        ]),
        null,
        'No son ingresos ni egresos: los depósitos pasan plata de un medio a otro y los retiros son lo que se llevan los socios.'
      )
    )
  }
  return sheets
}

function fmt(iso: string): string {
  const [y, mo, da] = iso.split('-')
  return `${da}/${mo}/${y}`
}

/** Nombre de archivo sugerido: "Contabilidad - Noviembre 2026.xlsx" */
export function accountingXlsxFileName(sheet: Pick<AccountingSheet, 'unit' | 'period'>): string {
  return `Contabilidad - ${accountingPeriodLabel(sheet.unit, sheet.period)}.xlsx`
}
