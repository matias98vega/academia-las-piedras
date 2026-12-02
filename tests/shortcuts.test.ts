import { describe, expect, it } from 'vitest'
import { comboFromEvent, resolveShortcuts, shortcutLabel, shortcutProblem, SHORTCUT_ACTIONS } from '../src/shared/shortcuts'

const ev = (key: string, code: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
  key,
  code,
  ctrlKey: !!mods.ctrl,
  metaKey: false,
  altKey: !!mods.alt,
  shiftKey: !!mods.shift
})

describe('atajos de teclado', () => {
  it('los de fábrica siguen el orden del menú y no se repiten', () => {
    const map = resolveShortcuts({})
    expect(map['nav.todo']).toBe('Ctrl+1')
    expect(map['nav.exams']).toBe('Ctrl+4')
    expect(map['nav.statsMonth']).toBe('Ctrl+8')
    const used = Object.values(map).filter(Boolean)
    expect(new Set(used).size).toBe(used.length)
    expect(SHORTCUT_ACTIONS.every((a) => !a.default || !shortcutProblem(a.default))).toBe(true)
  })

  it('los guardados pisan a los de fábrica (null = sin atajo)', () => {
    const map = resolveShortcuts({ 'nav.exams': 'Ctrl+Shift+P', 'nav.agenda': null })
    expect(map['nav.exams']).toBe('Ctrl+Shift+P')
    expect(map['nav.agenda']).toBeNull()
    expect(map['nav.todo']).toBe('Ctrl+1')
  })

  it('arma la combinación de la tecla apretada, sin importar Shift en los números', () => {
    expect(comboFromEvent(ev('4', 'Digit4', { ctrl: true }))).toBe('Ctrl+4')
    expect(comboFromEvent(ev('$', 'Digit4', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+4')
    expect(comboFromEvent(ev('p', 'KeyP', { ctrl: true, alt: true }))).toBe('Ctrl+Alt+P')
    expect(comboFromEvent(ev('F1', 'F1'))).toBe('F1')
    expect(comboFromEvent(ev('ArrowLeft', 'ArrowLeft', { alt: true }))).toBe('Alt+ArrowLeft')
    expect(comboFromEvent(ev('Control', 'ControlLeft', { ctrl: true }))).toBeNull()
  })

  it('no acepta letras solas ni las combinaciones de copiar, pegar…', () => {
    expect(shortcutProblem('A')).toMatch(/Ctrl o Alt/)
    expect(shortcutProblem('Shift+A')).toMatch(/Ctrl o Alt/)
    expect(shortcutProblem('Ctrl+C')).toMatch(/otra cosa/)
    expect(shortcutProblem('Ctrl+Shift+P')).toBeNull()
    expect(shortcutProblem('F2')).toBeNull()
    expect(shortcutLabel('Alt+ArrowLeft')).toBe('Alt+←')
  })
})
