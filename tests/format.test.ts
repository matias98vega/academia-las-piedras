import { describe, expect, it } from 'vitest'
import { formatCi, isValidUyCi, normalizePhone, scoreOptions, formatScore } from '../src/shared/format'
import { renderTemplate } from '../src/shared/message'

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
  it('escala', () => {
    expect(scoreOptions(1, 10, 0.5)).toHaveLength(19)
    expect(formatScore(2.5)).toBe('2,5')
  })
  it('bloques opcionales', () => {
    expect(renderTemplate('A\n[[x: {c}]]\nB', { c: '' })).toBe('A\n\nB')
    expect(renderTemplate('A\n[[x: {c}]]\nB', { c: 'hola' })).toBe('A\nx: hola\nB')
  })
})
