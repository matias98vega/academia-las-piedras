// Utilidades de agenda: horas, días y choques entre turnos. Sin dependencias, se usa en la app y en la base.

import type { Appointment, AppointmentInput, Course, StudentSummary, WorkDay, InstructorAbsence } from './types'

export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
export const WEEKDAYS_SHORT = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "08:30" → 510 */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** 510 → "08:30" */
export function fromMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function endTime(start: string, duration: number): string {
  return fromMinutes(toMinutes(start) + duration)
}

/** Fecha ISO a Date al mediodía (evita corrimientos por zona horaria). */
export function isoToDate(iso: string): Date {
  return new Date(`${iso}T12:00:00`)
}

export function dateToIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(iso: string, days: number): string {
  const d = isoToDate(iso)
  d.setDate(d.getDate() + days)
  return dateToIso(d)
}

/** 0 = lunes … 6 = domingo */
export function weekdayIndex(iso: string): number {
  return (isoToDate(iso).getDay() + 6) % 7
}

/**
 * Fechas de un turno que se repite cada semana: desde `from` (incluido), en esos días de la
 * semana (0 = lunes … 6 = domingo), durante `weeks` semanas contando la de `from`.
 */
export function weeklyDates(from: string, days: number[], weeks: number): string[] {
  const monday = addDays(from, -weekdayIndex(from))
  const sorted = [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b)
  const out: string[] = []
  for (let w = 0; w < weeks; w++) for (const d of sorted) {
    const iso = addDays(monday, w * 7 + d)
    if (iso >= from) out.push(iso)
  }
  return out
}

/** "a, b y c" */
export function joinList(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * Las fechas de una serie para un mensaje: "martes 02/12, 09/12 y 16/12" si caen todas el mismo
 * día de la semana; si no, "martes 02/12, jueves 04/12 y martes 09/12".
 */
export function seriesDayLabel(dates: string[]): string {
  const sorted = [...dates].sort()
  if (!sorted.length) return ''
  const sameWeekday = sorted.every((d) => weekdayIndex(d) === weekdayIndex(sorted[0]))
  if (!sameWeekday) return joinList(sorted.map(dayLabel))
  const short = sorted.map((d) => d.slice(8, 10) + '/' + d.slice(5, 7))
  return `${WEEKDAYS[weekdayIndex(sorted[0])]} ${joinList(short)}`
}

/** "sábado 29/11" */
export function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${WEEKDAYS[weekdayIndex(iso)]} ${d}/${m}`
}

/** "Sábado 29 de noviembre" */
export function longDayLabel(iso: string): string {
  const d = isoToDate(iso)
  const name = WEEKDAYS[weekdayIndex(iso)]
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${d.getDate()} de ${MONTHS[d.getMonth()]}`
}

/** "mañana", "hoy", "el sábado 29/11" — relativo a la fecha de envío. */
export function relativeDayLabel(iso: string, today: string): string {
  if (iso === today) return 'hoy'
  if (iso === addDays(today, 1)) return 'mañana'
  if (iso === addDays(today, 2)) return 'pasado mañana'
  return `el ${dayLabel(iso)}`
}

export function overlaps(aStart: string, aDur: number, bStart: string, bDur: number): boolean {
  const a0 = toMinutes(aStart)
  const b0 = toMinutes(bStart)
  return a0 < b0 + bDur && b0 < a0 + aDur
}

export interface Conflicts {
  instructor: Appointment | null
  vehicle: Appointment | null
  student: Appointment | null
}

/** Busca choques de un turno contra los turnos de ese día (los cancelados no cuentan). */
export function findConflicts(sameDay: Appointment[], input: Pick<AppointmentInput, 'id' | 'date' | 'start' | 'duration' | 'instructorId' | 'vehicleId' | 'studentCi'>): Conflicts {
  const others = sameDay.filter((a) => a.id !== input.id && a.date === input.date && a.status !== 'cancelled' && overlaps(a.start, a.duration, input.start, input.duration))
  return {
    instructor: input.instructorId ? (others.find((a) => a.instructorId === input.instructorId) ?? null) : null,
    vehicle: input.vehicleId ? (others.find((a) => a.vehicleId === input.vehicleId) ?? null) : null,
    student: others.find((a) => a.studentCi === input.studentCi) ?? null
  }
}

export function conflictMessages(c: Conflicts): string[] {
  const out: string[] = []
  const at = (a: Appointment) => `${a.start} a ${endTime(a.start, a.duration)}`
  if (c.instructor) out.push(`${c.instructor.instructorName ?? 'El instructor'} ya tiene clase con ${c.instructor.studentName} de ${at(c.instructor)}.`)
  if (c.vehicle) out.push(`${c.vehicle.vehicleName ?? 'El vehículo'} ya está ocupado con ${c.vehicle.studentName} de ${at(c.vehicle)}.`)
  if (c.student) out.push(`El alumno ya tiene un turno de ${at(c.student)} ese día.`)
  return out
}

/** ¿La ausencia corre ese día? (fechas y, si es semanal, el día de la semana) */
export function absenceOnDate(a: InstructorAbsence, date: string): boolean {
  if (date < a.from || (a.to !== null && date > a.to)) return false
  return !a.weekdays || a.weekdays.includes(weekdayIndex(date))
}

/** La ausencia del instructor que pisa ese horario, si hay (todo el día o una franja que se superpone). */
export function absenceAt(absences: InstructorAbsence[], instructorId: number | null, date: string, start: string, duration: number): InstructorAbsence | null {
  if (!instructorId) return null
  return (
    absences.find(
      (a) =>
        a.instructorId === instructorId &&
        absenceOnDate(a, date) &&
        (!a.start || !a.end || overlaps(a.start, toMinutes(a.end) - toMinutes(a.start), start, duration))
    ) ?? null
  )
}

/** "todo el día" o "de 14:00 a 16:00" */
export function absenceHours(a: Pick<InstructorAbsence, 'start' | 'end'>): string {
  return a.start && a.end ? `de ${a.start} a ${a.end}` : 'todo el día'
}

/** Cuándo: "del 15/12 al 31/12", "el 04/12", "los sábados", "los martes y jueves desde el 01/12". */
export function absenceWhen(a: Pick<InstructorAbsence, 'from' | 'to' | 'weekdays'>): string {
  const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
  if (a.weekdays?.length) {
    const days = joinList([...a.weekdays].sort((x, y) => x - y).map((d) => (WEEKDAYS[d].endsWith('s') ? WEEKDAYS[d] : `${WEEKDAYS[d]}s`)))
    return `los ${days}${a.to ? ` hasta el ${dm(a.to)}` : ''}`
  }
  return !a.to || a.to === a.from ? `el ${weekdayLabelShort(a.from)}` : `del ${dm(a.from)} al ${dm(a.to)}`
}
const weekdayLabelShort = (iso: string) => `${WEEKDAYS[weekdayIndex(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Mensaje de choque: "Gonzalo no está disponible: vacaciones (todo el día)." */
export function absenceMessage(a: InstructorAbsence): string {
  return `${a.instructorName} no está disponible${a.reason.trim() ? `: ${a.reason.trim()}` : ''} (${absenceHours(a)}).`
}

/** ¿El turno cae fuera del horario de la academia para ese día? */
export function outsideHours(hours: WorkDay[], date: string, start: string, duration: number): string | null {
  const day = hours[weekdayIndex(date)]
  if (!day || !day.open) return `La academia figura cerrada los ${WEEKDAYS[weekdayIndex(date)]}.`
  if (toMinutes(start) < toMinutes(day.start) || toMinutes(start) + duration > toMinutes(day.end)) {
    return `Queda fuera del horario de ese día (${day.start} a ${day.end}).`
  }
  return null
}

/** Horarios posibles para elegir: cada `step` minutos dentro del rango. */
export function timeOptions(from: string, to: string, step: number): string[] {
  const out: string[] = []
  for (let m = toMinutes(from); m < toMinutes(to); m += step) out.push(fromMinutes(m))
  return out
}

/** Próximo día hábil después de hoy (para los recordatorios: el sábado se avisa a los del lunes). */
export function nextOpenDay(today: string, hours: WorkDay[]): string {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i)
    if (hours[weekdayIndex(d)]?.open) return d
  }
  return addDays(today, 1)
}

/** Días entre dos fechas ISO (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((isoToDate(b).getTime() - isoToDate(a).getTime()) / 86_400_000)
}

/** Vencimiento del permiso: la fecha manual si hay, si no certificado + días de validez. */
export function permitExpiry(certDate: string, override: string | null, validDays: number): string {
  return override || addDays(certDate, validDays)
}

/** Un curso (alumno + categoría) con clases contratadas sin usar y sin ningún turno agendado. */
export interface WaitingCourse {
  student: StudentSummary
  course: Course
  /** Clases contratadas que todavía no hizo. */
  remaining: number
  /** Desde cuándo no viene: la última clase, o el alta si nunca vino. */
  since: string
  /** Días desde `since`. */
  days: number
  neverCame: boolean
}

/**
 * Alumnos activos que tienen clases contratadas sin usar pero ningún turno (clase o prueba)
 * agendado de hoy en adelante en esa categoría: hay que contactarlos para agendar.
 * Primero los que hace más tiempo que no vienen.
 */
export function studentsWithoutNextClass(students: StudentSummary[], upcoming: Appointment[], today: string): WaitingCourse[] {
  const scheduled = upcoming.filter((a) => a.status === 'scheduled' && a.date >= today)
  const rows: WaitingCourse[] = []
  for (const s of students) {
    if (!s.active) continue
    for (const course of s.courses) {
      const remaining = course.contracted - course.done
      if (remaining <= 0) continue
      // un turno sin categoría cuenta para cualquier curso del alumno
      const hasNext = scheduled.some((a) => a.studentCi === s.ci && (a.categoryId === null || a.categoryId === course.categoryId))
      if (hasNext) continue
      const since = s.lastLessonDate ?? s.createdAt.slice(0, 10)
      rows.push({ student: s, course, remaining, since, days: Math.max(0, daysBetween(since, today)), neverCame: !s.lastLessonDate })
    }
  }
  return rows.sort((a, b) => b.days - a.days || a.student.lastName.localeCompare(b.student.lastName))
}
