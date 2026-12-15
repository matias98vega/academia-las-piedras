import { METHOD_KIND_LABELS } from './types'
import { formatDate } from './format'
import { formatMoney } from './message'
import { methodByMonth, paymentCategories, totalsByKind, totalsByMethod, type AccountingEntry, type AccountingPayment, type AccountingReport } from './accounting'

/**
 * Informe contable para la contadora (mes o año), en PDF. Sigue lo que la academia llevaba en sus
 * planillas: cobros separados por categoría (auto, moto…) y por medio de pago, egresos con su medio,
 * el resultado de cada mes, depósitos y retiros de los socios, y el detalle de cada movimiento.
 * El proceso main lo convierte en PDF con printToPDF (ver `accountingPdf` en src/main/api.ts).
 */
export interface AccountingSheet {
  academy: string
  logo: string | null
  currency: string
  generatedOn: string // YYYY-MM-DD
  unit: 'month' | 'year'
  /** "2026-11" o "2026". */
  period: string
  /** Si se muestra el Nº de cada alumno (Configuración → General). */
  showNumbers: boolean
  report: AccountingReport
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function accountingPeriodLabel(unit: 'month' | 'year', period: string): string {
  if (unit === 'year') return `Año ${period}`
  const [y, m] = period.split('-').map(Number)
  return `${cap(MONTHS[m - 1])} ${y}`
}

/** Nombre de archivo sugerido: "Contabilidad - Noviembre 2026.pdf" */
export function accountingSheetFileName(sheet: Pick<AccountingSheet, 'unit' | 'period'>): string {
  return `Contabilidad - ${accountingPeriodLabel(sheet.unit, sheet.period)}.pdf`
}

export function accountingSheetHtml(sheet: AccountingSheet): string {
  const r = sheet.report
  const money = (n: number) => esc(formatMoney(Math.round(n * 100) / 100, sheet.currency))
  /** Celda de importe: vacía si es 0, como en las planillas. */
  const amt = (n: number | undefined) => (n ? money(n) : '')
  const cats = paymentCategories(r)
  const methods = totalsByMethod(r)
  /** Para qué sirve cada medio (ej. "Débito / Crédito"). */
  const kindsOf = (m: string) => (r.methodKinds[m] ?? []).filter((k) => k !== 'other').map((k) => METHOD_KIND_LABELS[k]).join(' / ')
  const kinds = totalsByKind(r)
  const byKind = (k: AccountingEntry['kind']) => r.entries.filter((e) => e.kind === k).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const expenses = byKind('expense')
  const incomes = byKind('income')
  const deposits = byKind('deposit')
  const withdrawals = byKind('withdrawal')
  const deposited = deposits.reduce((a, e) => a + e.amount, 0)
  const catTotal = (c: string) => r.payments.filter((p) => p.categoryName === c).reduce((a, p) => a + p.amount, 0)
  const title = accountingPeriodLabel(sheet.unit, sheet.period)
  const months = sheet.unit === 'year' ? Array.from({ length: 12 }, (_, i) => `${sheet.period}-${String(i + 1).padStart(2, '0')}`) : []
  const shortMonth = (m: string) => cap(MONTHS[Number(m.slice(5, 7)) - 1].slice(0, 3))
  const hasMoves = deposits.length > 0 || withdrawals.length > 0

  // ---------- resumen ----------
  const tiles: [string, string, string?][] = [
    ...cats.map((c): [string, string] => [`Cobros ${c}`, money(catTotal(c))]),
    ...(r.otherIncome || !cats.length ? ([['Otros ingresos', money(r.otherIncome)]] as [string, string][]) : []),
    ['Total ingresos', money(r.income)],
    ['Egresos', money(r.expense)],
    ['Resultado', money(r.result), r.result < 0 ? 'neg' : 'pos'],
    ...(r.withdrawals ? ([['Retiros de socios', money(r.withdrawals)]] as [string, string][]) : []),
    ...(deposited ? ([['Depósitos', money(deposited)]] as [string, string][]) : [])
  ]
  const summary = `<div class="tiles">${tiles
    .map(([k, v, cls]) => `<div class="tile${cls ? ` ${cls}` : ''}"><span>${esc(k)}</span><b>${v}</b></div>`)
    .join('')}</div>`

  // ---------- año: mes a mes ----------
  const monthRows = months.map((m) => {
    const inMonth = <T extends { date: string }>(xs: T[]) => xs.filter((x) => x.date.startsWith(m))
    const pays = inMonth(r.payments)
    const ents = inMonth(r.entries)
    const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0)
    const byCat = Object.fromEntries(cats.map((c) => [c, sum(pays.filter((p) => p.categoryName === c))]))
    const other = sum(ents.filter((e) => e.kind === 'income'))
    const income = sum(pays) + other
    const expense = sum(ents.filter((e) => e.kind === 'expense'))
    return { m, byCat, other, income, expense, result: income - expense, withdrawals: sum(ents.filter((e) => e.kind === 'withdrawal')) }
  })
  const yearTable = months.length
    ? `<h2>Mes a mes</h2>
<table class="t">
  <thead><tr><th>Mes</th>${cats.map((c) => `<th class="r">Cobros ${esc(c)}</th>`).join('')}<th class="r">Otros ingresos</th><th class="r">Total ingresos</th><th class="r">Egresos</th><th class="r">Resultado</th>${
      r.withdrawals ? '<th class="r">Retiros de socios</th>' : ''
    }</tr></thead>
  <tbody>${monthRows
    .map(
      (x) =>
        `<tr><td>${esc(cap(MONTHS[Number(x.m.slice(5)) - 1]))}</td>${cats.map((c) => `<td class="r">${amt(x.byCat[c])}</td>`).join('')}<td class="r">${amt(x.other)}</td><td class="r b">${amt(
          x.income
        )}</td><td class="r">${amt(x.expense)}</td><td class="r b ${x.result < 0 ? 'neg' : x.result > 0 ? 'pos' : ''}">${x.income || x.expense ? money(x.result) : ''}</td>${
          r.withdrawals ? `<td class="r">${amt(x.withdrawals)}</td>` : ''
        }</tr>`
    )
    .join('')}</tbody>
  <tfoot><tr><td>Total</td>${cats.map((c) => `<td class="r">${money(catTotal(c))}</td>`).join('')}<td class="r">${money(r.otherIncome)}</td><td class="r">${money(r.income)}</td><td class="r">${money(
    r.expense
  )}</td><td class="r ${r.result < 0 ? 'neg' : 'pos'}">${money(r.result)}</td>${r.withdrawals ? `<td class="r">${money(r.withdrawals)}</td>` : ''}</tr></tfoot>
</table>`
    : ''

  // ---------- por medio de pago ----------
  const sumCol = (f: (t: (typeof methods)[number]) => number) => methods.reduce((a, t) => a + f(t), 0)
  const methodTable = methods.length
    ? `<h2>Por medio de pago</h2>
<table class="t">
  <thead><tr><th>Medio</th><th>Tipo</th>${cats.map((c) => `<th class="r">Cobros ${esc(c)}</th>`).join('')}<th class="r">Otros ingresos</th><th class="r">Total ingresos</th><th class="r">Egresos</th>${
      hasMoves ? '<th class="r">Depósitos</th><th class="r">Retiros</th>' : ''
    }<th class="r">Neto</th></tr></thead>
  <tbody>${methods
    .map(
      (t) =>
        `<tr><td class="b">${esc(t.method)}</td><td class="muted">${esc(kindsOf(t.method))}</td>${cats.map((c) => `<td class="r">${amt(t.students[c])}</td>`).join('')}<td class="r">${amt(
          t.otherIncome
        )}</td><td class="r b">${amt(t.income)}</td><td class="r">${amt(t.expense)}</td>${
          hasMoves ? `<td class="r">${t.depositsIn - t.depositsOut ? money(t.depositsIn - t.depositsOut) : ''}</td><td class="r">${amt(t.withdrawals)}</td>` : ''
        }<td class="r b ${t.net < 0 ? 'neg' : ''}">${money(t.net)}</td></tr>`
    )
    .join('')}</tbody>
  <tfoot><tr><td colspan="2">Total</td>${cats.map((c) => `<td class="r">${money(catTotal(c))}</td>`).join('')}<td class="r">${money(r.otherIncome)}</td><td class="r">${money(r.income)}</td><td class="r">${money(
    r.expense
  )}</td>${hasMoves ? `<td class="r"></td><td class="r">${money(r.withdrawals)}</td>` : ''}<td class="r">${money(sumCol((t) => t.net))}</td></tr></tfoot>
</table>
<p class="note">Neto = lo que entró menos lo que salió por ese medio${hasMoves ? ' (los depósitos pasan plata de un medio a otro y los retiros son de los socios; ninguno cambia el resultado)' : ''}.</p>`
    : ''

  // ---------- por tipo de pago (contado, débito, crédito, transferencia) ----------
  const kindTable = kinds.length
    ? `<h3>Por tipo de pago</h3>
<table class="t" style="width:auto;min-width:50%">
  <thead><tr><th>Tipo</th><th class="r">Ingresos</th><th class="r">Egresos</th></tr></thead>
  <tbody>${kinds.map((k) => `<tr><td class="b">${esc(METHOD_KIND_LABELS[k.kind])}</td><td class="r">${amt(k.income)}</td><td class="r">${amt(k.expense)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td><td class="r">${money(r.income)}</td><td class="r">${money(r.expense)}</td></tr></tfoot>
</table>`
    : ''

  // año: cada categoría (y los egresos) por medio, mes a mes, como la hoja "Totales mensuales"
  const monthGrid = (heading: string, items: { date: string; method: string; amount: number }[]) => {
    if (!items.length) return ''
    const rows = methodByMonth(items, r.methodOrder)
    const col = (m: string) => rows.reduce((a, x) => a + (x.months[m] ?? 0), 0)
    return `<section class="keep"><h3>${esc(heading)}</h3>
<table class="t small">
  <thead><tr><th>Medio</th>${months.map((m) => `<th class="r">${shortMonth(m)}</th>`).join('')}<th class="r">Total</th></tr></thead>
  <tbody>${rows.map((x) => `<tr><td class="b">${esc(x.method)}</td>${months.map((m) => `<td class="r">${amt(x.months[m])}</td>`).join('')}<td class="r b">${money(x.total)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td>${months.map((m) => `<td class="r">${amt(col(m))}</td>`).join('')}<td class="r">${money(rows.reduce((a, x) => a + x.total, 0))}</td></tr></tfoot>
</table></section>`
  }
  const yearByMethod = months.length
    ? [
        ...cats.map((c) => monthGrid(`Cobros ${c}, por medio de pago`, r.payments.filter((p) => p.categoryName === c))),
        monthGrid('Otros ingresos, por medio de pago', incomes),
        monthGrid('Egresos, por medio de pago', expenses)
      ].join('')
    : ''

  // ---------- por tipo ----------
  const typeTable = (heading: string, rows: { name: string; total: number }[], total: number) =>
    rows.length
      ? `<section><h2>${esc(heading)}</h2><table class="t">
  <thead><tr><th>Tipo</th><th class="r">Importe</th><th class="r">%</th></tr></thead>
  <tbody>${rows.map((x) => `<tr><td>${esc(x.name)}</td><td class="r">${money(x.total)}</td><td class="r muted">${total ? Math.round((x.total / total) * 100) : 0}%</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td><td class="r">${money(total)}</td><td></td></tr></tfoot>
</table></section>`
      : ''
  const otherByType = r.incomeByCategory.filter((c) => incomes.some((e) => e.categoryName === c.name))
  const types = `<div class="cols">${typeTable('Egresos por tipo', r.expenseByCategory, r.expense)}${typeTable('Otros ingresos por tipo', otherByType, r.otherIncome)}</div>`

  // ---------- depósitos y retiros ----------
  const movesTable = hasMoves
    ? `<div class="cols">${
        deposits.length
          ? `<section><h2>Depósitos</h2><table class="t">
  <thead><tr><th>Fecha</th><th>De</th><th>A</th><th>Observaciones</th><th class="r">Importe</th></tr></thead>
  <tbody>${deposits.map((e) => `<tr><td class="nw">${esc(formatDate(e.date))}</td><td>${esc(e.method)}</td><td>${esc(e.toMethod)}</td><td class="muted">${esc(e.note || e.description)}</td><td class="r">${money(e.amount)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td colspan="4">Total</td><td class="r">${money(deposited)}</td></tr></tfoot>
</table></section>`
          : ''
      }${
        withdrawals.length
          ? `<section><h2>Retiros de socios</h2><table class="t">
  <thead><tr><th>Fecha</th><th>Socio</th><th>Medio</th><th>Observaciones</th><th class="r">Importe</th></tr></thead>
  <tbody>${withdrawals.map((e) => `<tr><td class="nw">${esc(formatDate(e.date))}</td><td>${esc(e.categoryName)}</td><td>${esc(e.method)}</td><td class="muted">${esc(e.note || e.description)}</td><td class="r">${money(e.amount)}</td></tr>`).join('')}</tbody>
  <tfoot>${partnerTotals(withdrawals)
    .map(([name, t]) => `<tr><td colspan="4">Total ${esc(name)}</td><td class="r">${money(t)}</td></tr>`)
    .join('')}</tfoot>
</table></section>`
          : ''
      }</div>`
    : ''

  // ---------- detalle ----------
  const paymentsDetail = cats
    .map((c) => {
      const list = r.payments.filter((p) => p.categoryName === c)
      return `<h2>Cobros a alumnos · ${esc(c)} <small>${list.length} ${list.length === 1 ? 'pago' : 'pagos'}</small></h2>
<table class="t detail">
  <thead><tr><th>Fecha</th>${sheet.showNumbers ? '<th class="r">Nº</th>' : ''}<th>Alumno</th><th>Paquete</th><th>Medio</th><th>Tipo</th><th>Comprobante</th><th>Factura</th><th>Nota</th><th class="r">Importe</th></tr></thead>
  <tbody>${list.map((p) => paymentRow(p)).join('')}</tbody>
  <tfoot><tr><td colspan="${sheet.showNumbers ? 9 : 8}">Total ${esc(c)}</td><td class="r">${money(catTotal(c))}</td></tr></tfoot>
</table>`
    })
    .join('')
  function paymentRow(p: AccountingPayment): string {
    return `<tr><td class="nw">${esc(formatDate(p.date))}</td>${sheet.showNumbers ? `<td class="r muted">${esc(p.fileNumber)}</td>` : ''}<td>${esc(p.studentName)}</td><td class="muted">${esc(
      p.packageLabel
    )}</td><td>${esc(p.method)}</td><td class="muted">${esc(METHOD_KIND_LABELS[p.methodKind])}</td><td>${esc(p.voucher)}</td><td>${esc(p.invoice)}</td><td class="muted">${esc(p.note)}</td><td class="r">${money(p.amount)}</td></tr>`
  }
  const entryDetail = (heading: string, list: AccountingEntry[], total: number) =>
    list.length
      ? `<h2>${esc(heading)} <small>${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'}</small></h2>
<table class="t detail">
  <thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th>Factura</th><th>Medio</th><th>Tipo de pago</th><th>Observaciones</th><th class="r">Importe</th></tr></thead>
  <tbody>${list
    .map(
      (e) =>
        `<tr><td class="nw">${esc(formatDate(e.date))}</td><td>${esc(e.categoryName)}</td><td>${esc(e.description)}</td><td>${esc(e.invoice)}</td><td>${esc(e.method)}</td><td class="muted">${esc(METHOD_KIND_LABELS[e.methodKind])}</td><td class="muted">${esc(e.note)}</td><td class="r">${money(
          e.amount
        )}</td></tr>`
    )
    .join('')}</tbody>
  <tfoot><tr><td colspan="7">Total</td><td class="r">${money(total)}</td></tr></tfoot>
</table>`
      : ''

  const empty = !r.payments.length && !r.entries.length

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${esc(accountingSheetFileName(sheet).replace(/\.pdf$/, ''))}</title>
<style>
  @page { size: A4 landscape; margin: 12mm 12mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; color: #171717; font-size: 10px; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  header { display: flex; align-items: center; gap: 14px; padding-bottom: 10px; border-bottom: 1.5px solid #171717; }
  header img { width: 52px; height: 52px; border-radius: 50%; }
  header .academy { font-size: 15px; font-weight: 700; }
  header .doc { color: #525252; font-size: 11px; }
  header .date { margin-left: auto; color: #737373; text-align: right; }
  h1 { margin: 14px 0 10px; font-size: 22px; letter-spacing: -0.01em; }
  h2 { font-size: 12px; margin: 18px 0 6px; break-after: avoid; }
  h2 small { color: #737373; font-weight: 400; font-size: 10px; margin-left: 6px; }
  h3 { font-size: 11px; margin: 12px 0 5px; break-after: avoid; }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; }
  .tile { border: 1px solid #d4d4d4; border-radius: 6px; padding: 6px 10px; min-width: 120px; display: flex; flex-direction: column; }
  .tile span { color: #737373; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
  .tile b { font-size: 14px; font-variant-numeric: tabular-nums; }
  .tile.pos b, .pos { color: #15803d; }
  .tile.neg b, .neg { color: #b91c1c; }
  table { border-collapse: collapse; width: 100%; }
  .t th, .t td { border: 1px solid #d4d4d4; padding: 3px 6px; }
  .t thead th { background: #f5f5f5; font-weight: 600; font-size: 9px; text-align: left; vertical-align: bottom; }
  .t tfoot td { background: #f5f5f5; font-weight: 600; }
  .t tr { break-inside: avoid; }
  .t.small { font-size: 9px; table-layout: fixed; }
  .t.small th:first-child { width: 92px; }
  .t.small th:last-child { width: 72px; }
  .t.small th, .t.small td { padding: 2px 4px; }
  .r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  th.r { text-align: right; }
  .b { font-weight: 600; }
  .nw { white-space: nowrap; }
  .muted { color: #525252; }
  .note, .empty { color: #737373; margin: 5px 0 0; }
  .cols { display: flex; gap: 24px; align-items: flex-start; }
  .cols > section { flex: 1; min-width: 0; }
  .keep { break-inside: avoid; }
</style></head>
<body>
  <header>
    ${sheet.logo ? `<img src="${sheet.logo}" alt="">` : ''}
    <div><div class="academy">${esc(sheet.academy || 'Academia de manejo')}</div><div class="doc">Informe contable</div></div>
    <div class="date">Generado el ${esc(formatDate(sheet.generatedOn))}<br>Del ${esc(formatDate(r.from))} al ${esc(formatDate(r.to))}</div>
  </header>
  <h1>${esc(title)}</h1>
  ${
    empty
      ? '<p class="empty">No hay movimientos en este período.</p>'
      : `${summary}
  ${yearTable}
  ${methodTable}
  ${kindTable}
  ${yearByMethod}
  ${types}
  ${movesTable}
  ${paymentsDetail}
  ${entryDetail('Egresos', expenses, r.expense)}
  ${entryDetail('Otros ingresos', incomes, r.otherIncome)}`
  }
</body></html>`
}

function partnerTotals(list: AccountingEntry[]): [string, number][] {
  const map = new Map<string, number>()
  for (const e of list) map.set(e.categoryName, (map.get(e.categoryName) ?? 0) + e.amount)
  return [...map]
}
