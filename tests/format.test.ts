import { describe, expect, it } from 'vitest'
import { formatCi, isValidUyCi, normalizePhone, scoreOptions, formatScore, sanitizeCiInput, sanitizePhoneInput, sanitizeNumberInput, validatePhone, formatPhone } from '../src/shared/format'
import { renderTemplate } from '../src/shared/message'
import { discountedAmount, formatPercent, paymentCredit } from '../src/shared/discount'
import { appDisplayName, buildIco, cleanAppName, DEFAULT_APP_NAME } from '../src/shared/desktop'

describe('format', () => {
  it('cédula', () => {
    expect(formatCi('45123371')).toBe('4.512.337-1')
    expect(formatCi('1234567')).toBe('123.456-7')
    expect(isValidUyCi('1.234.567-2')).toBe(true)
    expect(isValidUyCi('1.234.567-3')).toBe(false)
  })
  it('celular', () => {
    expect(normalizePhone('099 123 456')).toBe('59899123456')
    expect(normalizePhone('99123456')).toBe('59899123456')
    expect(normalizePhone('+54 9 11 5555 4444')).toBe('5491155554444')
    expect(normalizePhone('59899123456')).toBe('59899123456')
    expect(normalizePhone('')).toBeNull()
  })
  it('filtra lo que se tipea', () => {
    expect(sanitizeCiInput('4.9a48.124-5x9')).toBe('4.948.124-5')
    expect(sanitizePhoneInput('09a8 026-977')).toBe('098 026-977')
    expect(sanitizePhoneInput('+54 9 11x')).toBe('+54 9 11')
    expect(sanitizeNumberInput('2,5,3a', true)).toBe('2,53')
    expect(sanitizeNumberInput('1e5', false)).toBe('15')
  })
  it('valida y muestra celulares', () => {
    expect(validatePhone('098026977')).toBeNull()
    expect(validatePhone('98026977')).toBeNull()
    expect(validatePhone('0980269')).not.toBeNull()
    expect(validatePhone('+54 9 11 5555 4444')).toBeNull()
    expect(formatPhone('098026977')).toBe('098 026 977')
  })
  it('escala', () => {
    expect(scoreOptions(1, 10, 0.5)).toHaveLength(19)
    expect(formatScore(2.5)).toBe('2,5')
  })
  it('bloques opcionales', () => {
    expect(renderTemplate('A\n[[x: {c}]]\nB', { c: '' })).toBe('A\n\nB')
    expect(renderTemplate('A\n[[x: {c}]]\nB', { c: 'hola' })).toBe('A\nx: hola\nB')
  })
})

describe('nombre e ícono del escritorio', () => {
  it('limpia el nombre para que sirva de nombre de archivo', () => {
    expect(cleanAppName('  Gestión   Academia X  ')).toBe('Gestión Academia X')
    expect(cleanAppName('Academia "Sur" / Norte...')).toBe('Academia Sur Norte')
    expect(cleanAppName('con')).toBe('')
    expect(appDisplayName('')).toBe(DEFAULT_APP_NAME)
    expect(cleanAppName('x'.repeat(80))).toHaveLength(60)
  })

  it('arma un .ico con los PNG adentro', () => {
    const png = (w: number) => {
      const p = new Uint8Array(40)
      p.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      new DataView(p.buffer).setUint32(16, w)
      new DataView(p.buffer).setUint32(20, w)
      return p
    }
    const ico = buildIco([png(16), png(256)])
    const dv = new DataView(ico.buffer)
    expect([dv.getUint16(0, true), dv.getUint16(2, true), dv.getUint16(4, true)]).toEqual([0, 1, 2])
    expect(ico[6]).toBe(16)
    expect(ico[22]).toBe(0) // 256 se escribe como 0
    expect(dv.getUint32(6 + 12, true)).toBe(6 + 32) // la primera imagen, después del encabezado
    expect(dv.getUint32(22 + 12, true)).toBe(6 + 32 + 40)
    expect(ico.length).toBe(6 + 32 + 80)
    expect(() => buildIco([new Uint8Array(30)])).toThrow('PNG')
  })
})

describe('descuentos', () => {
  it('calcula lo que queda y formatea el porcentaje', () => {
    expect(discountedAmount(1200, 10)).toBe(1080)
    expect(discountedAmount(1200, 15)).toBe(1020)
    expect(discountedAmount(999, 33.33)).toBe(666.03)
    expect(formatPercent(12.5)).toBe('12,5 %')
    expect(paymentCredit({ amount: 1080, baseAmount: 1200 })).toBe(1200)
    expect(paymentCredit({ amount: 500, baseAmount: null })).toBe(500)
  })
})
