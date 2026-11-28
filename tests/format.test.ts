import { describe, expect, it } from 'vitest'
import { formatCi, isValidUyCi, normalizePhone, scoreOptions, formatScore, sanitizeCiInput, sanitizePhoneInput, sanitizeNumberInput, validatePhone, formatPhone } from '../src/shared/format'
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
