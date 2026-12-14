import { describe, expect, it } from 'vitest'
import { studentsWithoutNextClass } from '../src/shared/agenda'
import type { Appointment, StudentSummary } from '../src/shared/types'

const student = (ci: string, over: Partial<StudentSummary> = {}): StudentSummary => ({
  ci,
  fileNumber: '',
  firstName: 'Ana',
  lastName: ci,
  categoryId: 1,
  phone: '099123456',
  email: '',
  notes: '',
  active: true,
  createdAt: '2026-11-01T10:00:00.000Z',
  categoryName: 'A',
  courses: [{ categoryId: 1, categoryName: 'A', contracted: 10, done: 3, missed: 0 }],
  charged: 0,
  paid: 0,
  permitExpires: null,
  lessonsDone: 3,
  classesContracted: 10,
  lastLessonDate: '2026-11-20',
  lastLessonType: null,
  pendingSend: false,
  lastSendAt: null,
  noShows: 0,
  ...over
})

const turno = (studentCi: string, date: string, over: Partial<Appointment> = {}) => ({ studentCi, date, status: 'scheduled', categoryId: 1, kind: 'class', ...over }) as Appointment

describe('alumnos sin próxima clase', () => {
  it('lista a quien tiene clases sin usar y nada agendado, del que hace más que no viene al que menos', () => {
    const list = studentsWithoutNextClass(
      [
        student('1', { lastLessonDate: '2026-11-25' }),
        student('2', { lastLessonDate: '2026-11-10' }),
        student('3'), // tiene turno: no aparece
        student('4', { courses: [{ categoryId: 1, categoryName: 'A', contracted: 10, done: 10, missed: 0 }] }), // ya usó todas
        student('5', { active: false }), // finalizado
        student('6', { lastLessonDate: null }) // nunca vino: cuenta desde el alta
      ],
      [turno('3', '2026-12-02'), turno('1', '2026-11-29')], // el de '1' ya pasó
      '2026-11-30'
    )
    expect(list.map((r) => r.student.ci)).toEqual(['6', '2', '1'])
    expect(list[0]).toMatchObject({ neverCame: true, remaining: 7, days: 29 })
    expect(list[1].days).toBe(20)
  })

  it('separa por categoría: un turno de moto no cubre el curso de auto', () => {
    const s = student('7', { courses: [{ categoryId: 1, categoryName: 'A', contracted: 10, done: 2, missed: 0 }, { categoryId: 2, categoryName: 'G1', contracted: 5, done: 1, missed: 0 }] })
    const list = studentsWithoutNextClass([s], [turno('7', '2026-12-01', { categoryId: 2 })], '2026-11-30')
    expect(list.map((r) => r.course.categoryName)).toEqual(['A'])
  })
})
