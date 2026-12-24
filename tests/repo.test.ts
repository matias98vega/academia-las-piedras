import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { MIGRATIONS, Store } from '../src/main/db'
import { Repo } from '../src/main/repo'
import { nextExamMode, todoSectionsOrder } from '../src/shared/types'
import { absenceHours, absenceWhen, seriesDayLabel, weeklyDates } from '../src/shared/agenda'
import { itemAverage, studentSheetFileName, studentSheetHtml } from '../src/shared/student-sheet'
import { totalsByKind, totalsByMethod } from '../src/shared/accounting'
import { accountingSheetFileName, accountingSheetHtml } from '../src/shared/accounting-sheet'
import { accountingWorkbook } from '../src/shared/accounting-xlsx'
import { buildXlsx } from '../src/main/xlsx'
import { strFromU8, unzipSync } from 'fflate'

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
    repo.packageAdd('45123370', 1, 5, 'Compra extra')
    const items = repo.catalogList('eval_items')
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: items.map((i) => ({ itemId: i.id, score: 1 })) })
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
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: 'No controla vehículo', scores: sc([1, 1, null, null, null, 1, 1, 1, 1, 1, 1, 1]) })
    const id = repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 2, date: '2026-11-19', classTypeId: 1, instructorId: 2, hours: 1, comment: '', scores: sc([2.5, 1, 1, null, null, 1, 0 as never, 2, 2, 2, 2, 2].map((v) => (v === 0 ? 1 : v))) })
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
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: [{ itemId: items[0].id, score: 3 }] })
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
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: [{ itemId: items[0].id, score: 3 }] })
    expect(repo.catalogDelete('eval_items', items[0].id)).toBe('deactivated')
    expect(repo.catalogDelete('eval_items', items[1].id)).toBe('deleted')
    expect(repo.catalogList('eval_items')).toHaveLength(10)
  })

  it('lleva cursos separados de auto y moto', () => {
    addStudent() // categoría 1 (A), 10 clases
    repo.packageAdd('45123370', 3, 5, 'Curso de moto') // G1
    const items = repo.catalogList('eval_items')
    const sc = items.map((i) => ({ itemId: i.id, score: 2 }))
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-10', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: sc })
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 2, date: '2026-11-11', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: sc })
    const moto = repo.lessonSave({ categoryId: 3, studentCi: '45123370', number: 1, date: '2026-11-12', classTypeId: 1, instructorId: 1, hours: 1, comment: '', scores: items.map((i) => ({ itemId: i.id, score: 4 })) })
    const d = repo.studentGet('45123370')!
    expect(d.courses.map((c) => [c.categoryName, c.done, c.contracted])).toEqual([['A', 2, 10], ['G1', 1, 5]])
    const msg = repo.messageBuild(moto)
    expect(msg).toContain('Llevás 1 de 5 clases')
    expect(msg).not.toContain('antes') // no compara con las clases de auto
    expect(repo.studentsList({ categoryId: 3 })).toHaveLength(1)
  })

  it('agenda: detecta choques de instructor, vehículo y alumno', () => {
    addStudent()
    repo.studentSave({ ci: '3.987.650-9', firstName: 'Sofía', lastName: 'Rodríguez', categoryId: 1, phone: '', email: '', notes: '', active: true })
    const base = { date: '2026-12-01', duration: 60, categoryId: 1, classTypeId: 1, notes: '' }
    const a = repo.appointmentSave({ ...base, studentCi: '45123370', start: '09:00', instructorId: 1, vehicleId: 1 })
    expect(a.studentName).toBe('Lucía Fernández')
    // mismo instructor, se superpone
    expect(() => repo.appointmentSave({ ...base, studentCi: '39876509', start: '09:30', instructorId: 1, vehicleId: 2 })).toThrow(/Enzo ya tiene clase/)
    // otro instructor, mismo vehículo
    expect(() => repo.appointmentSave({ ...base, studentCi: '39876509', start: '09:30', instructorId: 2, vehicleId: 1 })).toThrow(/Auto ya está ocupado/)
    // otro instructor y otro vehículo: se puede
    expect(repo.appointmentSave({ ...base, studentCi: '39876509', start: '09:30', instructorId: 2, vehicleId: 2 }).id).toBeGreaterThan(0)
    // justo a continuación: se puede
    expect(repo.appointmentSave({ ...base, studentCi: '45123370', start: '10:00', instructorId: 1, vehicleId: 1 }).id).toBeGreaterThan(0)
    // cancelado libera el horario
    repo.appointmentSetStatus(a.id, 'cancelled')
    expect(repo.appointmentSave({ ...base, studentCi: '39876509', start: '08:30', duration: 30, instructorId: 1, vehicleId: 1 }).id).toBeGreaterThan(0)
    expect(repo.appointmentCounts('2026-12-01', '2026-12-31')).toEqual({ '2026-12-01': 3 })
  })

  it('agenda: arma confirmación y recordatorio', () => {
    addStudent()
    repo.settingsSet({ academyName: 'Academia Las Piedras' })
    const a = repo.appointmentSave({ studentCi: '45123370', date: '2026-11-29', start: '10:00', duration: 90, categoryId: 1, instructorId: 2, vehicleId: 1, classTypeId: 1, notes: '' })
    const conf = repo.appointmentMessage(a.id, 'appointment', undefined, '2026-11-28')
    expect(conf).toContain('📅 domingo 29/11')
    expect(conf).toContain('🕐 10:00 a 11:30')
    expect(conf).toContain('👤 Instructor: Mauro')
    expect(conf).toContain('🚙 Vehículo: Auto')
    expect(conf).not.toContain('📝')
    const rem = repo.appointmentMessage(a.id, 'reminder', undefined, '2026-11-28')
    expect(rem).toContain('que mañana tenés clase')
    repo.appointmentMarkSent(a.id, 'reminder')
    expect(repo.appointmentGet(a.id)!.reminderSentAt).not.toBeNull()
  })

  it('ficha en PDF: planilla por clase, promedios, pruebas y comentarios solo si se comparten', () => {
    addStudent()
    repo.settingsSet({ academyName: 'Academia <Test>' })
    const items = repo.catalogList('eval_items')
    const sc = (vals: (number | null)[]) => items.map((it, i) => ({ itemId: it.id, score: vals[i] ?? null }))
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 1, date: '2026-11-16', classTypeId: 1, instructorId: 1, hours: 1, comment: 'Arranque <bien>', scores: sc([1, 2]) })
    repo.lessonSave({ categoryId: 1, studentCi: '45123370', number: 2, date: '2026-11-19', classTypeId: 1, instructorId: 2, hours: 1, comment: '', scores: sc([2.5, null]) })
    const ex = repo.appointmentSave({ kind: 'exam', examMode: 'theory_practice', studentCi: '45123370', date: '2026-11-25', start: '09:00', duration: 90, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: null, notes: '' })
    repo.examSetResult(ex.id, 'failed', 'practice', false, '2026-11-26')

    const sheet = repo.studentSheet('4.512.337-0', 1, '2026-11-30')
    expect(sheet.course).toEqual({ done: 2, contracted: 10, missed: 0 })
    expect(sheet.lessons.map((l) => l.number)).toEqual([1, 2])
    expect(itemAverage({ ...sheet, logo: null }, items[0].id)).toBe(1.8) // (1 + 2,5) / 2 = 1,75 → 1,8
    expect(itemAverage({ ...sheet, logo: null }, items[1].id)).toBe(2) // el "no se practicó" no cuenta
    const html = studentSheetHtml({ ...sheet, logo: null })
    expect(html).toContain('Lucía Fernández')
    expect(html).toContain('Academia &lt;Test&gt;') // se escapa
    expect(html).toContain('4.512.337-0')
    expect(html).toContain('No aprobó</span> (el práctico)')
    expect(html).not.toContain('Arranque &lt;bien') // comentarios internos por defecto
    expect(studentSheetFileName({ ...sheet, logo: null })).toBe('Ficha - Lucía Fernández (A).pdf')
    repo.settingsSet({ shareInstructorComment: true })
    expect(studentSheetHtml({ ...repo.studentSheet('45123370', 1, '2026-11-30'), logo: null })).toContain('Arranque &lt;bien&gt;')
  })

  it('disponibilidad: las ausencias bloquean al agendar y avisan de las clases que ya había', () => {
    addStudent()
    const base = { studentCi: '45123370', duration: 60, categoryId: 1, vehicleId: 1, classTypeId: 1, notes: '' }
    // clase ya agendada con Enzo (1) el jueves 10/12 a las 10
    repo.appointmentSave({ ...base, date: '2026-12-10', start: '10:00', instructorId: 1 })
    // vacaciones del 08/12 al 12/12, todo el día: avisa de esa clase
    const vac = { instructorId: 1, from: '2026-12-08', to: '2026-12-12', weekdays: null, start: null, end: null, reason: 'Vacaciones' }
    expect(repo.absenceClashes(vac, '2026-12-01').map((a) => a.date)).toEqual(['2026-12-10'])
    repo.absenceSave(vac)
    // la clase que ya estaba queda para reagendar (panel de la Agenda)
    const toFix = repo.appointmentsInAbsences('2026-12-01')
    expect(toFix.map((x) => [x.appointment.date, x.absence.reason])).toEqual([['2026-12-10', 'Vacaciones']])
    expect(repo.appointmentsInAbsences('2026-12-11')).toHaveLength(0) // ya pasó
    expect(() => repo.appointmentSave({ ...base, date: '2026-12-09', start: '15:00', instructorId: 1 })).toThrow('Enzo no está disponible: Vacaciones (todo el día).')
    // otro instructor ese día, sí
    expect(repo.appointmentSave({ ...base, date: '2026-12-09', start: '15:00', instructorId: 2 }).id).toBeGreaterThan(0)

    // Mauro (2) no trabaja los sábados a la mañana, desde el 01/12 y sin fin
    const sab = repo.absenceSave({ instructorId: 2, from: '2026-12-01', to: null, weekdays: [5], start: '08:00', end: '12:00', reason: '' })
    expect(absenceWhen(sab)).toBe('los sábados')
    expect(absenceHours(sab)).toBe('de 08:00 a 12:00')
    expect(() => repo.appointmentSave({ ...base, date: '2027-03-06', start: '11:30', instructorId: 2 })).toThrow(/Mauro no está disponible/)
    expect(repo.appointmentSave({ ...base, date: '2027-03-06', start: '12:00', instructorId: 2 }).id).toBeGreaterThan(0) // justo después
    expect(repo.appointmentSave({ ...base, date: '2027-03-05', start: '09:00', instructorId: 2 }).id).toBeGreaterThan(0) // viernes

    // una serie que pisa las vacaciones no se crea
    expect(() => repo.appointmentSaveSeries({ ...base, date: '2026-12-03', start: '18:00', instructorId: 1 }, ['2026-12-03', '2026-12-10'])).toThrow('jueves 10/12: Enzo no está disponible')
    expect(repo.absencesList({ from: '2026-12-01', to: '2026-12-31' })).toHaveLength(2)
    expect(() => repo.absenceSave({ instructorId: 1, from: '2026-12-10', to: '2026-12-01', weekdays: null, start: null, end: null, reason: '' })).toThrow(/posterior/)
  })

  it('pendientes: junta recordatorios, confirmaciones, pruebas sin resultado, ausencias y módulos apagados', () => {
    addStudent() // Lucía, con celular
    const base = { studentCi: '45123370', duration: 60, categoryId: 1, vehicleId: 1, classTypeId: 1, notes: '' }
    // martes 01/12/2026 a las 10:00 (600 min)
    const later = repo.appointmentSave({ ...base, date: '2026-12-01', start: '18:00', instructorId: 1 }) // hoy, más tarde: recordatorio
    repo.appointmentSave({ ...base, date: '2026-12-01', start: '08:00', instructorId: 2 }) // hoy, ya empezó: nada
    const week = repo.appointmentSave({ ...base, date: '2026-12-07', start: '09:00', instructorId: 1 }) // en 6 días: confirmación
    const exam = repo.appointmentSave({ ...base, kind: 'exam', examMode: 'theory_practice', date: '2026-11-28', start: '09:00', instructorId: 1, classTypeId: null })
    repo.absenceSave({ instructorId: 1, from: '2026-12-07', to: '2026-12-07', weekdays: null, start: null, end: null, reason: 'Trámite' })

    const t = repo.todoList('2026-12-01', 600)
    expect(t.reminders.map((a) => a.id)).toEqual([later.id])
    expect(t.reschedule.map((r) => r.appointment.id)).toEqual([week.id]) // cae en la ausencia: va a reagendar, no a confirmar
    expect(t.confirmations.map((a) => a.id)).not.toContain(week.id)
    expect(t.examResults.map((a) => a.id)).toEqual([exam.id])
    repo.appointmentMarkSent(later.id, 'reminder')
    expect(repo.todoList('2026-12-01', 600).reminders).toHaveLength(0)

    // con la Agenda apagada no aparece nada de turnos
    repo.settingsSet({ modules: { agenda: false, permits: true, payments: true, accounting: true, sends: true, stats: true } })
    const off = repo.todoList('2026-12-01', 600)
    expect(off.reminders.length + off.reschedule.length + off.examResults.length + off.confirmations.length + off.waiting.length).toBe(0)
  })

  it('pendientes: el orden guardado se respeta y se completa con las secciones que falten', () => {
    expect(repo.settingsGet().todoSections.slice(0, 2)).toEqual([{ id: 'reschedule', highlight: true }, { id: 'examResults', highlight: true }])
    repo.settingsSet({ todoSections: [{ id: 'debts', highlight: true }, { id: 'debts', highlight: false }, { id: 'nada' as never, highlight: true }, { id: 'reschedule', highlight: false }] })
    const order = todoSectionsOrder(repo.settingsGet().todoSections)
    expect(order.slice(0, 3)).toEqual([{ id: 'debts', highlight: true }, { id: 'reschedule', highlight: false }, { id: 'examResults', highlight: true }])
    expect(order).toHaveLength(9)
  })

  it('agenda: turnos que se repiten (fechas, todo o nada y una sola confirmación)', () => {
    // martes 01/12/2026: martes y jueves durante 3 semanas, sin el jueves anterior al inicio
    expect(weeklyDates('2026-12-01', [1, 3], 3)).toEqual(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15', '2026-12-17'])
    expect(weeklyDates('2026-12-03', [1, 3], 2)).toEqual(['2026-12-03', '2026-12-08', '2026-12-10'])
    expect(seriesDayLabel(['2026-12-15', '2026-12-01', '2026-12-08'])).toBe('martes 01/12, 08/12 y 15/12')
    expect(seriesDayLabel(['2026-12-01', '2026-12-03'])).toBe('martes 01/12 y jueves 03/12')

    addStudent()
    repo.studentSave({ ci: '3.987.650-9', firstName: 'Sofía', lastName: 'Rodríguez', categoryId: 1, phone: '', email: '', notes: '', active: true })
    const base = { studentCi: '45123370', start: '18:00', duration: 60, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: 1, notes: '' }
    // Enzo ya tiene clase el 08/12 a las 18: la serie no se crea (ninguna fecha) y el error dice cuál
    repo.appointmentSave({ ...base, studentCi: '39876509', date: '2026-12-08' })
    expect(() => repo.appointmentSaveSeries({ ...base, date: '2026-12-01' }, ['2026-12-01', '2026-12-08', '2026-12-15'])).toThrow(/martes 08\/12: Enzo ya tiene clase/)
    expect(repo.appointmentsList({ from: '2026-12-01', to: '2026-12-31', studentCi: '45123370' })).toHaveLength(0)

    // sin la fecha ocupada sí se crea, una por fecha
    const list = repo.appointmentSaveSeries({ ...base, date: '2026-12-01' }, ['2026-12-15', '2026-12-01'])
    expect(list.map((a) => a.date)).toEqual(['2026-12-01', '2026-12-15'])
    const conf = repo.appointmentSeriesMessage(list.map((a) => a.id), '2026-11-30')
    expect(conf).toContain('tus clases de manejo')
    expect(conf).toContain('📅 martes 01/12 y 15/12')
    expect(conf).toContain('🕐 18:00 a 19:00')
    list.forEach((a) => repo.appointmentMarkSent(a.id, 'appointment'))
    expect(repo.appointmentsList({ from: '2026-12-01', to: '2026-12-31', studentCi: '45123370' }).every((a) => a.confirmationSentAt)).toBe(true)
  })
})

describe('actualización de una base existente', () => {
  it('pasa las clases de la versión anterior al curso de la categoría del alumno', async () => {
    const SQL = await initSqlJs({ locateFile: () => wasm })
    const db = new SQL.Database()
    MIGRATIONS[0](db)
    MIGRATIONS[1](db)
    db.run('PRAGMA user_version = 2')
    db.run("INSERT INTO students (ci, first_name, last_name, category_id, created_at, updated_at) VALUES ('45123370','Lucía','F',3,'x','x')")
    db.run("INSERT INTO class_packages (student_ci, quantity, date) VALUES ('45123370', 10, '2026-11-01')")
    db.run("INSERT INTO lessons (student_ci, number, date, created_at, updated_at) VALUES ('45123370', 1, '2026-11-02', 'x', 'x')")
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'acad-old-')), 'datos.db')
    fs.writeFileSync(f, Buffer.from(db.export()))
    const migrated = new Repo(await Store.open(f, wasm))
    const d = migrated.studentGet('45123370')!
    expect(d.courses).toEqual([{ categoryId: 3, categoryName: 'G1', contracted: 10, done: 1, missed: 0 }])
    expect(d.lessons[0].categoryName).toBe('G1')
    expect(migrated.catalogList('vehicles').map((v) => v.name)).toEqual(['Auto', 'Moto'])
    expect(migrated.templatesList('reminder')).toHaveLength(1)
    // la base ya tenía alumnos: es de Las Piedras y se queda con su nombre y su logo
    expect(migrated.settingsGet()).toMatchObject({ academyName: 'Academia Las Piedras', academyLogo: 'builtin' })
  })

  it('una instalación nueva arranca sin nombre ni logo; el logo se valida al guardarlo', () => {
    expect(repo.settingsGet()).toMatchObject({ academyName: '', academyLogo: '' })
    expect(repo.settingsSet({ academyLogo: 'data:image/png;base64,iVBORw0KGgo=' }).academyLogo).toMatch(/^data:image\/png/)
    expect(() => repo.settingsSet({ academyLogo: 'https://example.com/logo.png' })).toThrow(/PNG o JPG/)
    expect(repo.settingsSet({ academyLogo: '' }).academyLogo).toBe('')
  })
})

describe('datos de prueba', () => {
  // importa demo.ts recién acá (la primera vez se compila); en las máquinas de GitHub puede pasar los 5 s
  it('se cargan y se quitan sin tocar alumnos reales', async () => {
    const { loadDemoData, removeDemoData, hasDemoData } = await import('../src/main/demo')
    repo.studentSave({ ci: '4.948.124-5', firstName: 'Real', lastName: 'Alumno', categoryId: 1, phone: '', email: '', notes: '', active: true, initialClasses: 10 })
    loadDemoData(repo, '2026-11-28')
    expect(hasDemoData(repo)).toBe(true)
    expect(repo.studentsList({ status: 'all' })).toHaveLength(9)
    expect(repo.appointmentsList({ from: '2026-11-28', to: '2026-12-31' }).length).toBeGreaterThan(5)
    expect(repo.studentGet('47762093')!.courses.map((c) => c.categoryName)).toEqual(['A', 'G1'])
    expect(removeDemoData(repo)).toBe(8)
    expect(repo.studentsList({ status: 'all' }).map((s) => s.firstName)).toEqual(['Real'])
    expect(repo.appointmentsList({ from: '2000-01-01', to: '2999-12-31' })).toHaveLength(0)
  }, 20_000)
})

describe('pruebas y vehículos', () => {
  it('instancias de prueba: vienen las de la pizarra, deciden qué rinde y se conservan al mover el turno', () => {
    addStudent()
    const list = repo.catalogList('exam_instances')
    expect(list.map((x) => x.name)).toEqual(['Pv', 'Pv/St', 'RP/Prac', 'RP/Teo', 'PD/Prac'])
    const rpPrac = list.find((x) => x.name === 'RP/Prac')!
    expect(rpPrac).toMatchObject({ description: 'Repite el práctico', examMode: 'practice' })
    // la instancia manda sobre el examMode que llegue
    const base = { kind: 'exam' as const, examMode: 'theory_practice' as const, studentCi: '45123370', date: '2026-12-09', start: '10:15', duration: 60, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: null, notes: '' }
    const a = repo.appointmentSave({ ...base, examInstanceId: rpPrac.id })
    expect(a).toMatchObject({ examInstanceId: rpPrac.id, examInstanceName: 'RP/Prac', examInstanceDescription: 'Repite el práctico', examMode: 'practice' })
    // un cambio rápido (sin examInstanceId) no la borra
    const moved = repo.appointmentSave({ ...base, id: a.id, start: '11:00', examMode: a.examMode })
    expect(moved).toMatchObject({ start: '11:00', examInstanceName: 'RP/Prac' })
    // se editan y se agregan
    const nueva = repo.catalogSave('exam_instances', { name: 'Esp', description: 'Prueba especial', examMode: 'practice' })
    expect(nueva).toMatchObject({ name: 'Esp', description: 'Prueba especial', examMode: 'practice', active: true })
    repo.catalogSave('exam_instances', { id: rpPrac.id, name: 'RP/Prac', description: 'Repite el práctico (otra vez)' })
    expect(repo.appointmentGet(a.id)!.examInstanceDescription).toBe('Repite el práctico (otra vez)')
    // usada en un turno: queda desactivada en vez de borrarse
    expect(repo.catalogDelete('exam_instances', rpPrac.id)).toBe('deactivated')
    expect(repo.catalogDelete('exam_instances', nueva.id)).toBe('deleted')
  })

  it('agenda una prueba, usa su plantilla y el recordatorio la menciona', () => {
    addStudent()
    const a = repo.appointmentSave({ kind: 'exam', examMode: 'theory_practice', studentCi: '45123370', date: '2026-12-01', start: '09:00', duration: 60, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: null, notes: 'En la Intendencia' })
    expect(a.kind).toBe('exam')
    const conf = repo.appointmentMessage(a.id, 'appointment', undefined, '2026-11-28')
    expect(conf).toContain('Te confirmamos tu prueba teórica y práctica 📝')
    expect(conf).toContain('📌 En la Intendencia')
    expect(repo.appointmentMessage(a.id, 'reminder', undefined, '2026-11-30')).toContain('mañana tenés prueba teórica y práctica')
    // una prueba también ocupa al instructor
    expect(() => repo.appointmentSave({ studentCi: '45123370', date: '2026-12-01', start: '09:30', duration: 60, categoryId: 1, instructorId: 1, vehicleId: 2, classTypeId: 1, notes: '' })).toThrow()
  })

  it('registra el resultado de la prueba, felicita y sabe qué prueba le toca después', () => {
    addStudent()
    const exam = (date: string, examMode: 'theory_practice' | 'practice') =>
      repo.appointmentSave({ kind: 'exam', examMode, studentCi: '45123370', date, start: '09:00', duration: 60, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: null, notes: '' })
    const first = exam('2026-11-20', 'theory_practice')
    // no se puede cargar el resultado de una prueba que todavía no pasó
    expect(() => repo.examSetResult(first.id, 'failed', 'practice', false, '2026-11-19')).toThrow()
    const failed = repo.examSetResult(first.id, 'failed', 'practice', false, '2026-11-21')
    expect(failed.examResult).toBe('failed')
    expect(failed.examFailedPart).toBe('practice')
    expect(failed.status).toBe('done')
    // aprobó el teórico: la próxima es solo práctica; si no aprobó el teórico, vuelve a rendir los dos
    expect(nextExamMode([failed])).toBe('practice')
    expect(nextExamMode([{ ...failed, examFailedPart: 'theory' }])).toBe('theory_practice')
    expect(nextExamMode([])).toBe('theory_practice')

    const second = exam('2026-11-27', 'practice')
    // en una prueba solo práctica no se guarda "qué parte"
    expect(repo.examSetResult(second.id, 'failed', 'theory', false, '2026-11-28').examFailedPart).toBeNull()
    const passed = repo.examSetResult(second.id, 'passed', null, true, '2026-11-28')
    expect(passed.examResult).toBe('passed')
    expect(repo.studentGet('45123370')!.student.active).toBe(false)
    expect(repo.examStats('2026-11-01', '2026-11-30')).toEqual({ passed: 1, failed: 1 })

    const msg = repo.studentMessage('exam_passed', '45123370', String(passed.id))
    expect(msg).toContain('¡Felicitaciones, Lucía!')
    expect(msg).toContain('de la categoría A')
    repo.studentMarkSent('45123370', 'exam_passed', String(passed.id))
    expect(repo.appointmentGet(passed.id)!.congratsSentAt).not.toBeNull()

    // borrar el resultado lo vuelve a agendado
    expect(repo.examSetResult(second.id, null).status).toBe('scheduled')
  })

  it('resumen del mes: clases por instructor, vehículos, alumnos nuevos, pruebas, faltas y cobrado', () => {
    addStudent()
    const [i1, i2] = repo.catalogList('instructors')
    let n = 0
    const lesson = (date: string, instructorId: number, hours: number) =>
      repo.lessonSave({ studentCi: '45123370', number: ++n, date, categoryId: 1, classTypeId: 1, instructorId, hours, comment: '', scores: [] })
    lesson('2026-11-03', i1.id, 1)
    lesson('2026-11-10', i1.id, 1.5)
    lesson('2026-11-12', i2.id, 1)
    lesson('2026-10-30', i1.id, 1) // otro mes: no cuenta
    const turno = (date: string, start: string, duration: number) =>
      repo.appointmentSave({ studentCi: '45123370', date, start, duration, categoryId: 1, instructorId: i1.id, vehicleId: 1, classTypeId: 1, notes: '' })
    turno('2026-11-03', '09:00', 60)
    turno('2026-11-10', '09:00', 90)
    repo.appointmentMarkNoShow(turno('2026-11-17', '09:00', 60).id, false, '2026-11-30') // falta: no usa el auto
    turno('2026-11-29', '09:00', 60) // todavía no pasó: no cuenta
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-05', amount: 3000, method: 'Efectivo', note: '' })
    repo.paymentSave({ studentCi: '45123370', date: '2026-10-05', amount: 1000, method: 'Efectivo', note: '' })

    const r = repo.monthSummary('2026-11', '2026-11-20')
    expect(r.lessons).toBe(3)
    expect(r.hours).toBe(3.5)
    expect(r.byInstructor).toEqual([
      { name: i1.name, lessons: 2, hours: 2.5 },
      { name: i2.name, lessons: 1, hours: 1 }
    ])
    expect(r.byVehicle).toEqual([{ name: 'Auto', turns: 2, hours: 2.5 }])
    expect(r.noShows).toBe(1)
    expect(r.collected).toBe(3000)
    expect(r.exams).toEqual({ passed: 0, failed: 0 })
    expect(r.byDay).toHaveLength(30)
    expect(r.byDay.find((d) => d.date === '2026-11-10')!.lessons).toBe(1)
    expect(r.newStudents.map((s) => s.name)).toEqual(repo.studentsList({}).filter((s) => s.createdAt.startsWith('2026-11')).map((s) => `${s.firstName} ${s.lastName}`))
  })

  it('resumen del año y general: mes a mes, por año, por categoría y clases hasta aprobar', () => {
    addStudent()
    const [i1] = repo.catalogList('instructors')
    let n = 0
    const lesson = (date: string, hours = 1) =>
      repo.lessonSave({ studentCi: '45123370', number: ++n, date, categoryId: 1, classTypeId: 1, instructorId: i1.id, hours, comment: '', scores: [] })
    lesson('2025-12-20')
    lesson('2026-01-10', 1.5)
    lesson('2026-03-02')
    lesson('2026-03-09')
    repo.paymentSave({ studentCi: '45123370', date: '2026-03-01', amount: 2000, method: 'Efectivo', note: '' })
    const exam = repo.appointmentSave({ kind: 'exam', examMode: 'theory_practice', studentCi: '45123370', date: '2026-03-20', start: '09:00', duration: 60, categoryId: 1, instructorId: i1.id, vehicleId: 1, classTypeId: null, notes: '' })
    repo.examSetResult(exam.id, 'passed', null, false, '2026-03-21')
    lesson('2026-04-01') // después de aprobar: no cuenta para el promedio

    const y = repo.yearSummary(2026)
    expect(y.months).toHaveLength(12)
    expect(y.months.map((m) => m.lessons)).toEqual([1, 0, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(y.totals).toMatchObject({ lessons: 4, hours: 4.5, examsPassed: 1, collected: 2000 })
    expect(y.byInstructor).toEqual([{ name: i1.name, lessons: 4, hours: 4.5 }])
    expect(y.firstYear).toBe(2025) // la primera clase es de 2025

    const o = repo.overallSummary('2026-11-30')
    expect(o.since).toBe('2025-12-20')
    expect(o.years.map((p) => [p.key, p.lessons])).toEqual([
      ['2025', 1],
      ['2026', 4]
    ])
    expect(o.totals.lessons).toBe(5)
    expect(o.months[0].key).toBe('2025-12')
    expect(o.months.at(-1)!.key).toBe('2026-11')
    expect(o.months.reduce((a, p) => a + p.lessons, 0)).toBe(5)
    expect(o.students).toEqual({ total: 1, active: 1, finished: 0 })
    expect(o.byCategory[0]).toMatchObject({ students: 1, lessons: 5 })
    expect(o.avgLessonsToPass).toBe(4) // las 4 clases hasta el 20/03
  })

  it('faltas: "no vino" cuenta por alumno y, si se elige, descuenta una clase', () => {
    addStudent()
    const turno = (date: string, start: string) =>
      repo.appointmentSave({ studentCi: '45123370', date, start, duration: 60, categoryId: 1, instructorId: 1, vehicleId: 1, classTypeId: 1, notes: '' })
    const course = () => repo.studentGet('45123370')!.courses.find((c) => c.categoryId === 1)!
    const summary = () => repo.studentsList({}).find((s) => s.ci === '45123370')!
    expect(course()).toMatchObject({ contracted: 10, done: 0, missed: 0 })

    const futuro = turno('2026-12-05', '09:00')
    expect(() => repo.appointmentMarkNoShow(futuro.id, true, '2026-12-01')).toThrow() // todavía no pasó

    const sinDescontar = repo.appointmentMarkNoShow(turno('2026-11-20', '09:00').id, false, '2026-12-01')
    expect(sinDescontar.status).toBe('no_show')
    expect(course()).toMatchObject({ done: 0, missed: 0 })

    const descontada = repo.appointmentMarkNoShow(turno('2026-11-22', '09:00').id, true, '2026-12-01')
    expect(descontada.noShowCharged).toBe(true)
    expect(course()).toMatchObject({ done: 1, missed: 1 })
    expect(summary().noShows).toBe(2)

    // "Quitar la falta": vuelve a agendado y ya no descuenta
    repo.appointmentSetStatus(descontada.id, 'scheduled')
    expect(course()).toMatchObject({ done: 0, missed: 0 })
    expect(summary().noShows).toBe(1)
  })

  it('plantillas de fábrica: no se borran, se restablecen; las nuevas sí se borran', () => {
    const [factory] = repo.templatesList('lesson')
    expect(factory.builtin).toBe(true)
    expect(() => repo.templateDelete(factory.id)).toThrow()
    repo.templateSave({ ...factory, body: 'Hola {nombre}' })
    expect(repo.templateReset(factory.id).body).toContain('Te compartimos el resumen de tu clase')
    const mine = repo.templateSave({ kind: 'lesson', name: 'Corta', body: 'Hola {nombre}', isDefault: false })
    expect(mine.builtin).toBe(false)
    repo.templateDelete(mine.id)
    expect(repo.templatesList('lesson').some((t) => t.id === mine.id)).toBe(false)
  })

  it('deshacer un borrado solo si no hubo otros cambios después', async () => {
    addStudent()
    const store = (repo as unknown as { s: Store }).s
    const before = store.checkpoint()
    repo.studentDelete('45123370')
    store.setUndo(before)
    expect(store.canUndo()).toBe(true)
    store.undo()
    repo.onDbReplaced()
    expect(repo.studentGet('45123370')).not.toBeNull()
    // con un cambio en el medio ya no se puede
    const again = store.checkpoint()
    repo.studentDelete('45123370')
    store.setUndo(again)
    repo.settingsSet({ academyName: 'Otra' })
    expect(() => store.undo()).toThrow()
    expect(repo.studentGet('45123370')).toBeNull()
  })

  it('el comentario del instructor es interno salvo que se active', () => {
    addStudent()
    const id = repo.lessonSave({ studentCi: '45123370', number: 1, date: '2026-11-20', categoryId: 1, classTypeId: 1, instructorId: 1, hours: 1, comment: 'Solo para la academia', scores: [] })
    expect(repo.messageBuild(id)).not.toContain('Solo para la academia')
    repo.settingsSet({ shareInstructorComment: true })
    expect(repo.messageBuild(id)).toContain('Solo para la academia')
  })

  it('los vehículos de fábrica quedan asociados a sus categorías', () => {
    const cats = Object.fromEntries(repo.catalogList('categories').map((c) => [c.name, c.id]))
    const v = Object.fromEntries(repo.catalogList('vehicles').map((x) => [x.name, x.categoryIds]))
    expect(v['Auto']).toEqual([cats['A'], cats['B']])
    expect(v['Moto']).toEqual([cats['G1'], cats['G2'], cats['G3']])
    const saved = repo.catalogSave('vehicles', { name: 'Auto 2', categoryIds: [cats['A']] })
    expect(saved.categoryIds).toEqual([cats['A']])
    expect(repo.templatesList('reminder')[0].body).toContain('{actividad}')
  })
})

describe('pagos y permisos', () => {
  it('calcula saldo, lista deudores y arma el recordatorio de pago', () => {
    repo.settingsSet({ academyName: 'Academia Las Piedras' })
    repo.studentSave({ ci: '4.512.337-0', firstName: 'Lucía', lastName: 'Fernández', categoryId: 1, phone: '099123456', email: '', notes: '', active: true, initialClasses: 10, initialPrice: 6000 })
    repo.packageAdd('45123370', 1, 5, 'Más clases', 3000)
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-20', amount: 4500, method: 'Efectivo', note: '' })
    const s = repo.studentsList({})[0]
    expect([s.charged, s.paid]).toEqual([9000, 4500])
    expect(repo.debts().map((d) => [d.studentName, d.balance])).toEqual([['Lucía Fernández', 4500]])
    const msg = repo.studentMessage('payment', '45123370')
    expect(msg).toContain('saldo pendiente de *$ 4.500*')
    expect(msg).toContain('Ya pagaste: $ 4.500')
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-25', amount: 4500, method: 'Transferencia', note: '' })
    expect(repo.debts()).toHaveLength(0)
    expect(() => repo.paymentSave({ studentCi: '45123370', date: '2026-11-25', amount: 0, method: '', note: '' })).toThrow(/mayor a 0/)
  })

  it('pagos con descuento: cobra lo que queda y el descuento salda la deuda', () => {
    repo.studentSave({ ci: '4.512.337-0', firstName: 'Lucía', lastName: 'Fernández', categoryId: 1, phone: '', email: '', notes: '', active: true, initialClasses: 10, initialPrice: 1200 })
    // el monto que llega se ignora: sale del monto base y el porcentaje
    repo.paymentSave({ studentCi: '45123370', date: '2026-12-01', amount: 1, baseAmount: 1200, discountPercent: 10, method: 'Efectivo', note: '' })
    let [p] = repo.paymentsList('45123370')
    expect([p.amount, p.baseAmount, p.discountPercent]).toEqual([1080, 1200, 10])
    expect(repo.studentsList({})[0].paid).toBe(1200)
    expect(repo.debts()).toHaveLength(0)
    expect(repo.accountingReport('2026-12-01', '2026-12-31').payments.map((x) => x.amount)).toEqual([1080])
    // editarlo sin descuento lo deja como un pago común
    repo.paymentSave({ id: p.id, studentCi: '45123370', date: '2026-12-01', amount: 1000, discountPercent: null, method: 'Efectivo', note: '' })
    ;[p] = repo.paymentsList('45123370')
    expect([p.amount, p.baseAmount, p.discountPercent]).toEqual([1000, null, null])
    expect(repo.debts()[0].balance).toBe(200)
    // porcentaje personalizado con decimales
    repo.paymentSave({ id: p.id, studentCi: '45123370', date: '2026-12-01', amount: 0, baseAmount: 1234, discountPercent: 12.5, method: 'Efectivo', note: '' })
    expect(repo.paymentsList('45123370')[0].amount).toBe(1079.75)
    expect(() => repo.paymentSave({ studentCi: '45123370', date: '2026-12-01', amount: 0, baseAmount: 1000, discountPercent: 100, method: 'Efectivo', note: '' })).toThrow(/menor a 100/)
    expect(() => repo.paymentSave({ studentCi: '45123370', date: '2026-12-01', amount: 0, discountPercent: 10, method: 'Efectivo', note: '' })).toThrow(/monto base/)
  })

  it('la lista de descuentos de la configuración', () => {
    expect(repo.settingsGet().discountPercents).toEqual([10, 15])
    expect(repo.settingsSet({ discountPercents: [20, 5, 10, 10, 0, 100, 12.345] }).discountPercents).toEqual([5, 10, 12.35, 20])
    expect(repo.settingsSet({ discountPercents: [] }).discountPercents).toEqual([])
  })

  it('calcula el vencimiento del permiso y avisa', () => {
    repo.studentSave({ ci: '4.512.337-0', firstName: 'Lucía', lastName: 'Fernández', categoryId: 1, phone: '', email: '', notes: '', active: true, initialClasses: 10, certDate: '2026-06-10' })
    const p = repo.permitsList('45123370')[0]
    expect(p.expires).toBe('2026-12-07') // 180 días
    expect(repo.permitAlerts('2026-11-01')).toHaveLength(0) // faltan 36 días (aviso a 20)
    const alerts = repo.permitAlerts('2026-11-28')
    expect(alerts.map((a) => a.daysLeft)).toEqual([9])
    expect(repo.studentMessage('permit', '45123370', '1', '2026-11-28')).toContain('(categoría A) vence en 9 días, el 07/12/2026')
    expect(repo.permitWarning('45123370', 1, '2026-12-10', '2026-12-01')).toContain('vence el 07/12/2026, antes de esa fecha')
    // si hoy ya está vencido, se dice que venció (como en Permisos)
    expect(repo.permitWarning('45123370', 1, '2026-12-10', '2026-12-09')).toContain('venció hace 2 días (07/12/2026)')
    expect(repo.permitWarning('45123370', 1, '2026-12-01')).toBeNull()
    // fecha manual (trámite PUNC)
    repo.permitSave('45123370', 1, '2026-06-10', '2027-01-15')
    expect(repo.permitsList('45123370')[0].expires).toBe('2027-01-15')
    expect(repo.studentsList({})[0].permitExpires).toBe('2027-01-15')
  })

  it('un módulo que la licencia no incluye se ve apagado y conserva lo que eligió la academia', () => {
    const all = repo.settingsGet().modules
    repo.setLicensedModules({ accounting: false })
    expect(repo.settingsGet().modules).toEqual({ ...all, accounting: false })
    // cambiar otro módulo (o insistir con ese) no pisa lo guardado
    expect(repo.settingsSet({ modules: { ...repo.settingsGet().modules, permits: false } }).modules).toMatchObject({ accounting: false, permits: false })
    expect(repo.settingsSet({ modules: { ...all, permits: false, accounting: true } }).modules.accounting).toBe(false)
    repo.setLicensedModules(null)
    expect(repo.settingsGet().modules).toEqual({ ...all, permits: false })
  })

  it('los módulos nuevos vienen prendidos y se pueden apagar', () => {
    expect(repo.settingsGet().modules).toEqual({ agenda: true, permits: true, payments: true, accounting: true, sends: true, stats: true })
    repo.settingsSet({ modules: { agenda: true, permits: false, payments: true, accounting: true, sends: true, stats: true } })
    expect(repo.settingsGet().modules.permits).toBe(false)
  })
})

describe('paquetes', () => {
  it('guarda paquetes por categoría y la contratación conserva nombre y precio', () => {
    const cats = Object.fromEntries(repo.catalogList('categories').map((c) => [c.name, c.id]))
    const p10 = repo.pricePackageSave({ name: 'Paquete 10 clases', quantity: 10, price: 5500, perClass: false, categoryIds: [cats['A'], cats['B']], active: true })
    const suelta = repo.pricePackageSave({ name: 'Clase suelta auto', quantity: 7, price: 650, perClass: true, categoryIds: [cats['A']], active: true })
    expect(suelta.quantity).toBe(1)
    repo.studentSave({ ci: '4.512.337-0', firstName: 'Lucía', lastName: 'F', categoryId: cats['A'], phone: '', email: '', notes: '', active: true, initialClasses: 10, initialPrice: 5500, initialPackageName: p10.name })
    repo.packageAdd('45123370', cats['A'], 3, '', 3 * 650, 'Clase suelta auto')
    repo.pricePackageSave({ ...p10, price: 6000 }) // sube el precio
    repo.pricePackageDelete(suelta.id)
    const pk = repo.studentGet('45123370')!.packages
    expect(pk.map((x) => [x.packageName, x.quantity, x.price])).toEqual([['Paquete 10 clases', 10, 5500], ['Clase suelta auto', 3, 1950]])
    expect(repo.pricePackagesList().map((x) => [x.name, x.price])).toEqual([['Paquete 10 clases', 6000]])
  })
})

describe('contabilidad', () => {
  const cat = (kind: 'expense_categories' | 'income_categories', name: string) => repo.catalogList(kind).find((c) => c.name === name)!.id

  it('trae tipos de egreso e ingreso de fábrica', () => {
    expect(repo.catalogList('expense_categories').map((c) => c.name)).toContain('Combustible')
    expect(repo.catalogList('income_categories').map((c) => c.name)).toContain('Otros ingresos')
  })

  it('suma egresos, otros ingresos y los pagos de los alumnos', () => {
    repo.studentSave({ ci: '45123370', firstName: 'Lucía', lastName: 'F', categoryId: null, phone: '', email: '', notes: '', active: true })
    repo.paymentSave({ studentCi: '45123370', date: '2026-12-03', amount: 3000, method: 'Efectivo', note: '' })
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-20', amount: 1000, method: 'Efectivo', note: '' })
    const fuel = cat('expense_categories', 'Combustible')
    repo.accountingSave({ kind: 'expense', date: '2026-12-05', amount: 1500, categoryId: fuel, description: 'Nafta auto 1', method: 'Tarjeta', note: '' })
    repo.accountingSave({ kind: 'expense', date: '2026-12-10', amount: 500.5, categoryId: fuel, description: '', method: 'Efectivo', note: '' })
    repo.accountingSave({ kind: 'expense', date: '2026-12-11', amount: 2000, categoryId: null, description: 'Varios', method: 'Efectivo', note: '' })
    repo.accountingSave({ kind: 'income', date: '2026-12-12', amount: 800, categoryId: cat('income_categories', 'Venta de material'), description: 'Manual', method: 'Efectivo', note: '' })
    repo.accountingSave({ kind: 'expense', date: '2027-01-02', amount: 99, categoryId: fuel, description: '', method: 'Efectivo', note: '' })

    const r = repo.accountingReport('2026-12-01', '2026-12-31')
    expect(r).toMatchObject({ studentPayments: 3000, otherIncome: 800, income: 3800, expense: 4000.5, result: -200.5 })
    expect(r.expenseByCategory).toEqual([
      { name: 'Combustible', total: 2000.5 },
      { name: 'Sin tipo', total: 2000 }
    ])
    expect(r.incomeByCategory).toEqual([
      { name: 'Cobros a alumnos', total: 3000 },
      { name: 'Venta de material', total: 800 }
    ])
    expect(r.entries.map((e) => e.date)).toEqual(['2026-12-12', '2026-12-11', '2026-12-10', '2026-12-05'])
    expect(r.months).toHaveLength(12)
    expect(r.months.at(-1)).toEqual({ month: '2026-12', income: 3800, expense: 4000.5, result: -200.5 })
    expect(r.months.at(-2)).toEqual({ month: '2026-11', income: 1000, expense: 0, result: 1000 })

    // con el módulo Pagos apagado, los pagos no cuentan
    repo.settingsSet({ modules: { ...repo.settingsGet().modules, payments: false } })
    expect(repo.accountingReport('2026-12-01', '2026-12-31')).toMatchObject({ studentPayments: 0, income: 800 })
  })

  it('valida, edita y borra; un tipo usado se desactiva en vez de borrarse', () => {
    expect(() => repo.accountingSave({ kind: 'expense', date: '2026-12-05', amount: 0, categoryId: null, description: '', method: '', note: '' })).toThrow(/mayor a 0/)
    const incomeId = cat('income_categories', 'Trámites')
    // un egreso no puede tener un tipo de la lista de ingresos (salvo que coincida el id con uno de egresos)
    const bogus = Math.max(...repo.catalogList('expense_categories', true).map((c) => c.id)) + 100
    expect(() => repo.accountingSave({ kind: 'expense', date: '2026-12-05', amount: 10, categoryId: bogus, description: '', method: '', note: '' })).toThrow(/ya no existe/)
    const e = repo.accountingSave({ kind: 'income', date: '2026-12-05', amount: 10, categoryId: incomeId, description: 'Trámite', method: 'Efectivo', note: '' })
    expect(e.categoryName).toBe('Trámites')
    const edited = repo.accountingSave({ ...e, amount: 25 })
    expect(edited.amount).toBe(25)
    expect(repo.catalogDelete('income_categories', incomeId)).toBe('deactivated')
    repo.accountingDelete(e.id)
    expect(repo.accountingReport('2026-12-01', '2026-12-31').entries).toHaveLength(0)
  })
})

describe('lo que pide la contadora', () => {
  const methodId = (name: string) => repo.catalogList('payment_methods', true).find((m) => m.name === name)!.id

  it('una base vieja pasa los medios usados a la lista, la categoría a los pagos y prende el Nº', async () => {
    const SQL = await initSqlJs({ locateFile: () => wasm })
    const db = new SQL.Database()
    for (let i = 0; i < 13; i++) MIGRATIONS[i](db)
    db.run('PRAGMA user_version = 13')
    db.run("INSERT INTO students (ci, first_name, last_name, category_id, created_at, updated_at) VALUES ('45123370','Lucía','F',3,'x','x')")
    db.run("INSERT INTO payments (student_ci, date, amount, method, note, created_at) VALUES ('45123370','2026-11-02',1000,'BBVA','','x')")
    db.run("INSERT INTO payments (student_ci, date, amount, method, note, created_at) VALUES ('45123370','2026-11-01',500,'Tarjeta','','x')")
    db.run("INSERT INTO payments (student_ci, date, amount, method, note, created_at) VALUES ('45123370','2026-10-01',500,'Cheque','','x')")
    db.run("INSERT INTO accounting_entries (kind, date, amount, method, created_at, updated_at) VALUES ('expense','2026-11-03',500,'Efectivo','x','x')")
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'acad-v13-')), 'datos.db')
    fs.writeFileSync(f, Buffer.from(db.export()))
    const migrated = new Repo(await Store.open(f, wasm))
    // los de fábrica, con sus tipos; los genéricos de antes quedan apagados y los demás usados, prendidos
    expect(migrated.catalogList('payment_methods', true).map((m) => [m.name, m.methodKinds!.join(','), m.active])).toEqual([
      ['Efectivo', 'cash', true],
      ['Visa', 'debit,credit', true],
      ['Mastercard', 'debit,credit', true],
      ['BBVA', 'transfer', true],
      ['Itaú', 'transfer', true],
      ['BROU', 'transfer', true],
      ['Mercado Pago', 'transfer', true],
      ['Otro', 'other', true],
      ['Cheque', 'other', true],
      ['Tarjeta', 'debit,credit', false]
    ])
    expect(migrated.paymentsList('45123370').map((p) => [p.method, p.methodKind])).toEqual([
      ['BBVA', 'transfer'],
      ['Tarjeta', 'debit'],
      ['Cheque', 'other']
    ])
    expect(migrated.paymentsList('45123370')[0]).toMatchObject({ categoryName: 'G1', voucher: '', invoice: '' })
    expect(migrated.accountingReport('2026-11-01', '2026-11-30')).toMatchObject({ expense: 500, studentPayments: 1500 })
    expect(migrated.accountingReport('2026-11-01', '2026-11-30').entries[0].methodKind).toBe('cash')
    expect(migrated.settingsGet().studentNumbers).toBe(true)
    expect(repo.settingsGet().studentNumbers).toBe(false)
  })

  it('Nº de alumno: opcional, único, se busca y se conserva al editar sin mandarlo', () => {
    repo.studentSave({ ci: '45123370', fileNumber: ' 64 ', firstName: 'Valentina', lastName: 'Castro', categoryId: 1, phone: '', email: '', notes: '', active: true })
    repo.studentSave({ ci: '39876509', firstName: 'Sofía', lastName: 'R', categoryId: 1, phone: '', email: '', notes: '', active: true })
    expect(repo.studentGet('45123370')!.student.fileNumber).toBe('64')
    expect(repo.studentGet('39876509')!.student.fileNumber).toBe('')
    expect(repo.studentsList({ search: '64' }).map((s) => s.lastName)).toEqual(['Castro'])
    expect(() => repo.studentSave({ ci: '39876509', fileNumber: '64', firstName: 'Sofía', lastName: 'R', categoryId: 1, phone: '', email: '', notes: '', active: true }, '39876509')).toThrow(
      /ya es de Valentina Castro/
    )
    repo.studentSave({ ci: '45123370', firstName: 'Valentina', lastName: 'Castro', categoryId: 1, phone: '', email: '', notes: 'x', active: true }, '45123370')
    expect(repo.studentGet('45123370')!.student.fileNumber).toBe('64')
  })

  it('pagos con curso, comprobante y factura; el curso sale solo si tiene uno', () => {
    repo.studentSave({ ci: '45123370', firstName: 'Ana', lastName: 'F', categoryId: 1, phone: '', email: '', notes: '', active: true, initialClasses: 10 })
    repo.paymentSave({ studentCi: '45123370', date: '2026-12-03', amount: 3000, method: 'Visa', methodKind: 'credit', note: '', voucher: ' 37 ', invoice: 'A-120' })
    repo.packageAdd('45123370', 3, 5, '')
    repo.paymentSave({ studentCi: '45123370', date: '2026-12-04', amount: 1000, method: 'Efectivo', note: '', categoryId: 3 })
    const [moto, auto] = repo.paymentsList('45123370')
    expect(auto).toMatchObject({ categoryName: 'A', method: 'Visa', methodKind: 'credit', voucher: '37', invoice: 'A-120' })
    // sin tipo, el primero para el que sirve el medio
    expect(moto).toMatchObject({ categoryName: 'G1', methodKind: 'cash' })
    // al editar sin mandar la categoría ni el tipo, se conservan
    repo.paymentSave({ id: auto.id, studentCi: '45123370', date: '2026-12-03', amount: 3100, method: 'Visa', note: '' })
    expect(repo.paymentsList('45123370')[1]).toMatchObject({ amount: 3100, categoryName: 'A', methodKind: 'credit' })
    // con otro medio, toma el tipo del medio nuevo
    repo.paymentSave({ id: auto.id, studentCi: '45123370', date: '2026-12-03', amount: 3100, method: 'BROU', note: '' })
    expect(repo.paymentsList('45123370')[1]).toMatchObject({ methodKind: 'transfer' })
    expect(() => repo.paymentSave({ studentCi: '45123370', date: '2026-12-03', amount: 1, method: 'Visa', methodKind: 'cheque' as never, note: '' })).toThrow(/desconocido/)
    expect(() => repo.catalogSave('payment_methods', { id: methodId('Visa'), name: 'Visa', methodKinds: [] })).toThrow(/al menos un tipo/)
  })

  it('depósitos y retiros no cambian el resultado; los totales por medio cierran', () => {
    repo.settingsSet({ studentNumbers: true })
    repo.studentSave({ ci: '45123370', fileNumber: '71', firstName: 'Ana', lastName: 'F', categoryId: 1, phone: '', email: '', notes: '', active: true })
    repo.packageAdd('45123370', 1, 10, '', 10200, 'Paquete 10 clases')
    const enzo = repo.catalogSave('partners', { name: 'Enzo' })
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-05', amount: 6000, method: 'Efectivo', note: '' })
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-06', amount: 4200, method: 'BBVA', note: '' })
    repo.paymentSave({ studentCi: '45123370', date: '2026-11-06', amount: 1500, method: 'Mastercard', methodKind: 'debit', voucher: '88', note: '' })
    repo.accountingSave({ kind: 'expense', date: '2026-11-07', amount: 1000, categoryId: null, description: 'UTE', method: 'Efectivo', invoice: 'F-1', note: '' })
    repo.accountingSave({ kind: 'deposit', date: '2026-11-08', amount: 3000, categoryId: null, description: '', method: 'Efectivo', toMethod: 'BBVA', note: '' })
    repo.accountingSave({ kind: 'withdrawal', date: '2026-11-09', amount: 2000, categoryId: enzo.id, description: '', method: 'BBVA', note: '' })
    expect(() => repo.accountingSave({ kind: 'deposit', date: '2026-11-08', amount: 1, categoryId: null, description: '', method: 'BBVA', toMethod: 'BBVA', note: '' })).toThrow(/otro medio/)
    expect(() => repo.accountingSave({ kind: 'withdrawal', date: '2026-11-08', amount: 1, categoryId: null, description: '', method: 'BBVA', note: '' })).toThrow(/socio/)

    const r = repo.accountingReport('2026-11-01', '2026-11-30')
    expect(r).toMatchObject({ income: 11700, expense: 1000, result: 10700, withdrawals: 2000 })
    expect(r.payments[0]).toMatchObject({ fileNumber: '71', categoryName: 'A', packageLabel: 'Paquete 10 clases' })
    expect(r.entries.find((e) => e.kind === 'withdrawal')!.categoryName).toBe('Enzo')
    expect(r.entries.find((e) => e.kind === 'expense')!.invoice).toBe('F-1')
    expect(r.methodKinds.BBVA).toEqual(['transfer'])
    expect(r.methodKinds.Visa).toEqual(['debit', 'credit'])
    expect(r.months.at(-1)).toMatchObject({ income: 11700, expense: 1000 })
    expect(totalsByKind(r)).toEqual([
      { kind: 'cash', income: 6000, expense: 1000 },
      { kind: 'debit', income: 1500, expense: 0 },
      { kind: 'transfer', income: 4200, expense: 0 }
    ])
    const byMethod = Object.fromEntries(totalsByMethod(r).map((t) => [t.method, t]))
    expect(byMethod.Efectivo).toMatchObject({ income: 6000, expense: 1000, depositsOut: 3000, net: 2000 })
    expect(byMethod.BBVA).toMatchObject({ income: 4200, depositsIn: 3000, withdrawals: 2000, net: 5200 })

    // cambiarle el nombre a un medio lo cambia en lo cargado; usado, no se borra
    repo.catalogSave('payment_methods', { id: methodId('BBVA'), name: 'BBVA cuenta', methodKinds: ['transfer'] })
    expect(repo.paymentsList('45123370').map((p) => p.method)).toContain('BBVA cuenta')
    expect(repo.accountingReport('2026-11-01', '2026-11-30').entries.find((e) => e.kind === 'deposit')!.toMethod).toBe('BBVA cuenta')
    expect(repo.catalogDelete('payment_methods', methodId('BBVA cuenta'))).toBe('deactivated')
    expect(repo.catalogDelete('payment_methods', methodId('Otro'))).toBe('deleted')
    expect(repo.catalogDelete('partners', enzo.id)).toBe('deactivated')

    // PDF y Excel
    const sheet = {
      academy: 'Academia',
      logo: null,
      currency: '$',
      generatedOn: '2026-12-14',
      unit: 'month' as const,
      period: '2026-11',
      showNumbers: true,
      report: repo.accountingReport('2026-11-01', '2026-11-30')
    }
    expect(accountingSheetFileName(sheet)).toBe('Contabilidad - Noviembre 2026.pdf')
    const html = accountingSheetHtml(sheet)
    expect(html).toContain('Cobros a alumnos · A')
    expect(html).toContain('Retiros de socios')
    expect(html).toContain('F-1')
    expect(html).toContain('Por tipo de pago')
    expect(html).toContain('Débito / Crédito')
    const book = accountingWorkbook({ ...sheet, unit: 'year', period: '2026', report: repo.accountingReport('2026-01-01', '2026-12-31') })
    expect(book.map((s) => s.name)).toEqual(['Resumen', 'Mensual por medio', 'Cobros a alumnos', 'Egresos', 'Depósitos y retiros'])
    const files = unzipSync(buildXlsx(book))
    expect(Object.keys(files)).toContain('xl/worksheets/sheet3.xml')
    const cobros = strFromU8(files['xl/worksheets/sheet3.xml'])
    expect(cobros).toContain('Paquete 10 clases')
    expect(cobros).toMatch(/<v>46331<\/v>/) // 05/11/2026 como fecha de Excel
    expect(strFromU8(files['xl/workbook.xml'])).toContain('name="Depósitos y retiros"')
  })
})

describe('PIN', () => {
  it('viene apagado, con las partes sensibles marcadas', () => {
    const s = repo.settingsGet()
    expect(s.pinEnabled).toBe(false)
    expect(s.pinAreas).toMatchObject({ payments: true, accounting: true, stats: true, settings: true, students: false })
  })

  it('se activa con pinSet, se revisa y no se puede prender con settingsSet', () => {
    expect(repo.settingsSet({ pinEnabled: true }).pinEnabled).toBe(false)
    expect(() => repo.pinSet('12a4')).toThrow('4 números')
    expect(repo.pinSet('1234').pinEnabled).toBe(true)
    expect(JSON.stringify(repo.settingsGet())).not.toContain('pinHash')
    expect(repo.pinCheck('1234').ok).toBe(true)
    expect(repo.pinCheck('4321').ok).toBe(false)
    // cambiarlo pide el actual
    expect(() => repo.pinSet('5555', '0000')).toThrow('actual')
    repo.pinSet('5555', '1234')
    expect(repo.pinCheck('5555').ok).toBe(true)
    // apagarlo también
    expect(() => repo.pinDisable('1234')).toThrow()
    expect(repo.pinDisable('5555').pinEnabled).toBe(false)
    expect(repo.pinCheck('9999').ok).toBe(true) // sin PIN no hay nada que pedir
  })

  it('después de 5 errores hace esperar', () => {
    repo.pinSet('1234')
    const t = 1_000_000
    for (let i = 0; i < 4; i++) expect(repo.pinCheck('0000', t)).toEqual({ ok: false, waitSeconds: 0 })
    expect(repo.pinCheck('0000', t)).toEqual({ ok: false, waitSeconds: 30 })
    // mientras espera, ni el correcto entra (y no tira error)
    expect(repo.pinCheck('1234', t + 1000)).toEqual({ ok: false, waitSeconds: 29 })
    expect(repo.pinCheck('1234', t + 31_000)).toEqual({ ok: true, waitSeconds: 0 })
  })

  it('pinClear lo quita (me olvidé el PIN)', () => {
    repo.pinSet('1234')
    repo.pinClear()
    expect(repo.settingsGet().pinEnabled).toBe(false)
  })
})
