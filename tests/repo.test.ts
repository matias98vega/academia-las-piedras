import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { Store } from '../src/main/db'
import { Repo } from '../src/main/repo'

const require = createRequire(import.meta.url)
const wasm = require.resolve('sql.js/dist/sql-wasm.wasm')

let repo: Repo
let file: string

beforeEach(async () => {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'acad-')), 'datos.db')
  repo = new Repo(await Store.open(file, wasm))
})

function addStudent(ci = '4.512.337-0') {
  return repo.studentSave({ ci, firstName: 'Lucía', lastName: 'Fernández', categoryId: 1, phone: '099 123 456', email: '', notes: '', active: true, initialClasses: 10 })
}

describe('repo', () => {
  it('crea datos iniciales', () => {
    expect(repo.catalogList('eval_items')).toHaveLength(12)
    expect(repo.catalogList('class_types').map((c) => c.name)).toEqual(['Normal', 'Evaluación', 'Pista'])
    expect(repo.settingsGet().scoreMax).toBe(10)
    expect(repo.templatesList()).toHaveLength(1)
  })

  it('guarda y busca alumnos por cédula y nombre', () => {
    addStudent()
    repo.studentSave({ ci: '3.987.650-9', firstName: 'Sofía', lastName: 'Rodríguez', categoryId: 2, phone: '', email: '', notes: '', active: true })
    expect(repo.studentsList({ search: '4.512' })).toHaveLength(1)
    expect(repo.studentsList({ search: '45123370' })[0].firstName).toBe('Lucía')
    expect(repo.studentsList({ search: 'lucia fern' })).toHaveLength(1)
    expect(repo.studentsList({ search: 'RODRIGUEZ' })[0].ci).toBe('39876509')
    expect(repo.studentsList({})).toHaveLength(2)
    expect(() => addStudent()).toThrow(/Ya hay/)
  })

  it('suma clases contratadas y cuenta realizadas', () => {
    addStudent()
    repo.packageAdd('45123370', 5, 'Compra extra')
    const items = repo.catalogList('eval_items')
    repo.lessonSave({ studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: items.map((i) => ({ itemId: i.id, score: 1 })) })
    const s = repo.studentsList({})[0]
    expect(s.classesContracted).toBe(15)
    expect(s.lessonsDone).toBe(1)
    expect(s.pendingSend).toBe(true)
  })

  it('arma el mensaje comparando con la clase anterior', () => {
    addStudent()
    repo.settingsSet({ academyName: 'Academia Test' })
    const items = repo.catalogList('eval_items')
    const sc = (vals: (number | null)[]) => items.map((it, i) => ({ itemId: it.id, score: vals[i] ?? null }))
    repo.lessonSave({ studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: 'No controla vehículo', scores: sc([1, 1, null, null, null, 1, 1, 1, 1, 1, 1, 1]) })
    const id = repo.lessonSave({ studentCi: '45123370', number: 2, date: '2026-11-19', classTypeId: 1, instructorId: 2, hours: 1, comment: '', scores: sc([2.5, 1, 1, null, null, 1, 0 as never, 2, 2, 2, 2, 2].map((v) => (v === 0 ? 1 : v))) })
    const msg = repo.messageBuild(id)
    expect(msg).toContain('Hola Lucía 👋 Te compartimos el resumen de tu clase 2 🚗')
    expect(msg).toContain('📅 19/11/2026 · Normal · instructor Mauro')
    expect(msg).toContain('• Manejo del vehículo: 2,5 ↑ (antes 1)')
    expect(msg).toContain('• Señalización: 1 (igual que antes)')
    expect(msg).toContain('• Cambio de frente: 1')
    expect(msg).toContain('⏸️ _No se practicó: atraque, marcha atrás._')
    expect(msg).not.toContain('Comentario del instructor')
    expect(msg).toContain('✅ Llevás 2 de 10 clases.')
    expect(msg).toContain('Academia Test')
    expect(msg).not.toMatch(/\{[a-z_]+\}/)
    repo.markSent(id, 'whatsapp')
    expect(repo.pendingSends().map((p) => p.lessonId)).not.toContain(id)
  })

  it('persiste en disco y cambia la cédula en cascada', async () => {
    addStudent()
    const items = repo.catalogList('eval_items')
    repo.lessonSave({ studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: [{ itemId: items[0].id, score: 3 }] })
    repo.studentSave({ ci: '5.203.118-0', firstName: 'Lucía', lastName: 'Fernández', categoryId: 1, phone: '', email: '', notes: '', active: true }, '45123370')
    const reopened = new Repo(await Store.open(file, wasm))
    const d = reopened.studentGet('52031180')!
    expect(d.lessons).toHaveLength(1)
    expect(d.classesContracted).toBe(10)
    expect(reopened.studentGet('45123370')).toBeNull()
  })

  it('valida cédula y celular', () => {
    const base = { firstName: 'A', lastName: 'B', categoryId: 1, email: '', notes: '', active: true }
    expect(() => repo.studentSave({ ...base, ci: '4.512.337-1', phone: '' })).toThrow(/verificador/)
    expect(() => repo.studentSave({ ...base, ci: '123', phone: '' })).toThrow(/7 u 8/)
    expect(() => repo.studentSave({ ...base, ci: '4.948.124-5', phone: '2600 1234' })).toThrow(/celular uruguayo/)
    expect(repo.studentSave({ ...base, ci: '4.948.124-5', phone: '098 026 977' }).ci).toBe('49481245')
  })

  it('actualiza la plantilla vieja sin editar a la de emojis', () => {
    expect(repo.templatesList()[0].body).toContain('👋')
  })

  it('desactiva en vez de borrar un ítem usado', () => {
    addStudent()
    const items = repo.catalogList('eval_items')
    repo.lessonSave({ studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: [{ itemId: items[0].id, score: 3 }] })
    expect(repo.catalogDelete('eval_items', items[0].id)).toBe('deactivated')
    expect(repo.catalogDelete('eval_items', items[1].id)).toBe('deleted')
    expect(repo.catalogList('eval_items')).toHaveLength(10)
  })
})
