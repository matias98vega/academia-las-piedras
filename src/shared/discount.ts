// Descuentos al registrar un pago (Configuración → Pagos y paquetes → Descuentos).
// Se cobra el monto base menos el porcentaje; el pago guarda los tres datos y el descuento
// también salda la deuda (el alumno que debía el monto base queda al día).

export const DEFAULT_DISCOUNT_PERCENTS = [10, 15]
export const MAX_DISCOUNT_PERCENTS = 8

/** Un porcentaje válido: mayor a 0 y menor a 100, con hasta 2 decimales. */
export function validDiscountPercent(p: unknown): p is number {
  return typeof p === 'number' && Number.isFinite(p) && p > 0 && p < 100
}

export function roundPercent(p: number): number {
  return Math.round(p * 100) / 100
}

/** Lo que queda después del descuento, redondeado a centésimos. */
export function discountedAmount(base: number, percent: number): number {
  return Math.round(base * (100 - percent)) / 100
}

/** La lista de la configuración: válidos, sin repetidos, de menor a mayor y como mucho 8. */
export function cleanDiscountPercents(list: unknown): number[] {
  if (!Array.isArray(list)) return [...DEFAULT_DISCOUNT_PERCENTS]
  const out: number[] = []
  for (const p of list) {
    if (!validDiscountPercent(p)) continue
    const r = roundPercent(p)
    if (!out.includes(r)) out.push(r)
  }
  return out.sort((a, b) => a - b).slice(0, MAX_DISCOUNT_PERCENTS)
}

/** "10 %", "12,5 %". */
export function formatPercent(p: number): string {
  return `${String(roundPercent(p)).replace('.', ',')} %`
}

/** Lo que el pago descuenta de la deuda: el monto base si tuvo descuento, si no lo cobrado. */
export function paymentCredit(p: { amount: number; baseAmount: number | null }): number {
  return p.baseAmount ?? p.amount
}
