// Motor de plantillas de mensajes.
//
// Sintaxis:
//   {variable}        se reemplaza por su valor.
//   [[ ... ]]         bloque opcional: desaparece si alguna variable de adentro está vacía.
//
// Las variables disponibles están en TEMPLATE_VARIABLES; para sumar una nueva,
// agregala ahí y calculala en buildContext.

import { formatDate, formatScore } from './format'
import type { Appointment, TemplateKind } from './types'
import { dayLabel, endTime, relativeDayLabel } from './agenda'

export const TEMPLATE_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'numero_clase', description: 'Número de la clase' },
  { key: 'fecha', description: 'Fecha de la clase (dd/mm/aaaa)' },
  { key: 'tipo', description: 'Tipo de clase (Normal, Evaluación, Pista…)' },
  { key: 'categoria', description: 'Categoría del curso (ej.: A, G1)' },
  { key: 'instructor', description: 'Nombre del instructor' },
  { key: 'horas', description: 'Duración en horas' },
  { key: 'puntuaciones', description: 'Lista de notas, comparadas con la vez anterior' },
  { key: 'no_practicados', description: 'Ítems que no se practicaron ese día' },
  { key: 'comentario', description: 'Comentario del instructor' },
  { key: 'clases_realizadas', description: 'Clases hechas hasta ahora' },
  { key: 'clases_contratadas', description: 'Clases contratadas en total' },
  { key: 'clases_restantes', description: 'Clases que le quedan' },
  { key: 'nota_maxima', description: 'Nota máxima de la escala' },
  { key: 'academia', description: 'Nombre de la academia' }
]

export const DEFAULT_TEMPLATE = `Hola {nombre} 👋 Te compartimos el resumen de tu clase {numero_clase} 🚗
📅 {fecha} · {tipo} · instructor {instructor}

📊 *Puntuaciones* (sobre {nota_maxima})
{puntuaciones}
[[⏸️ _No se practicó: {no_practicados}._]]
[[
💬 *Comentario del instructor*
{comentario}]]

✅ Llevás {clases_realizadas} de {clases_contratadas} clases. ¡Seguimos! 💪
[[{academia}]]`

const TEMPLATE_V1 = `Hola {nombre}, te compartimos el resumen de tu clase {numero_clase} ({fecha} · {tipo} · instructor {instructor}).

*Puntuaciones* (sobre {nota_maxima})
{puntuaciones}
[[_No se practicó: {no_practicados}._]]
[[
*Comentario del instructor*
{comentario}]]

Llevás {clases_realizadas} de {clases_contratadas} clases.
[[{academia}]]`

/** Plantillas predeterminadas anteriores: si la academia no las editó, se actualizan solas a la nueva. */
export const LEGACY_DEFAULT_TEMPLATES = [TEMPLATE_V1]

export interface ScoreLine {
  item: string
  score: number | null
  previous: number | null // última nota anterior de ese ítem, si existe
}

export interface MessageData {
  firstName: string
  lastName: string
  number: number
  date: string
  classType: string
  category?: string
  instructor: string
  hours: number
  comment: string
  lessonsDone: number
  classesContracted: number
  scoreMax: number
  academy: string
  scores: ScoreLine[]
}

export function scoreLine(l: ScoreLine): string {
  const now = formatScore(l.score)
  if (l.previous === null) return `• ${l.item}: ${now}`
  if (l.score === null) return `• ${l.item}: ${now}`
  const diff = l.score - l.previous
  if (Math.abs(diff) < 1e-9) return `• ${l.item}: ${now} (igual que antes)`
  const arrow = diff > 0 ? '↑' : '↓'
  return `• ${l.item}: ${now} ${arrow} (antes ${formatScore(l.previous)})`
}

export function buildContext(d: MessageData): Record<string, string> {
  const practiced = d.scores.filter((s) => s.score !== null)
  const skipped = d.scores.filter((s) => s.score === null)
  const skippedText = skipped.map((s) => s.item.toLowerCase()).join(', ')
  return {
    nombre: d.firstName,
    apellido: d.lastName,
    numero_clase: String(d.number),
    fecha: formatDate(d.date),
    tipo: d.classType,
    categoria: d.category ?? '',
    instructor: d.instructor,
    horas: formatScore(d.hours),
    puntuaciones: practiced.map(scoreLine).join('\n'),
    no_practicados: skippedText,
    comentario: d.comment.trim(),
    clases_realizadas: String(d.lessonsDone),
    clases_contratadas: String(d.classesContracted),
    clases_restantes: String(Math.max(0, d.classesContracted - d.lessonsDone)),
    nota_maxima: formatScore(d.scoreMax),
    academia: d.academy.trim()
  }
}

const VAR_RE = /\{([a-z_]+)\}/g

export function renderTemplate(body: string, ctx: Record<string, string>): string {
  // 1) bloques opcionales
  let out = body.replace(/\[\[([\s\S]*?)\]\]/g, (_, inner: string) => {
    const vars = [...inner.matchAll(VAR_RE)].map((m) => m[1])
    const allFilled = vars.every((v) => (ctx[v] ?? '').trim() !== '')
    return allFilled ? inner : ''
  })
  // 2) variables (las desconocidas se dejan como están para que se note el error)
  out = out.replace(VAR_RE, (m, key: string) => (key in ctx ? ctx[key] : m))
  // 3) prolijidad: sin espacios al final de línea y como mucho una línea en blanco seguida
  out = out
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return out
}

export function unknownVariables(body: string): string[] {
  const known = new Set(TEMPLATE_VARIABLES.map((v) => v.key))
  return [...new Set([...body.matchAll(VAR_RE)].map((m) => m[1]).filter((k) => !known.has(k)))]
}

// ---------- Mensajes de la agenda ----------


export const APPOINTMENT_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'dia', description: 'Día y fecha (ej.: sábado 29/11)' },
  { key: 'fecha', description: 'Fecha (dd/mm/aaaa)' },
  { key: 'cuando', description: '"hoy", "mañana" o el día, según cuándo se envía' },
  { key: 'hora', description: 'Hora de inicio' },
  { key: 'hora_fin', description: 'Hora de fin' },
  { key: 'duracion', description: 'Duración (ej.: 1 hora)' },
  { key: 'instructor', description: 'Nombre del instructor' },
  { key: 'vehiculo', description: 'Vehículo asignado' },
  { key: 'tipo', description: 'Tipo de clase' },
  { key: 'actividad', description: '"clase de manejo", "prueba práctica" o "prueba teórica y práctica"' },
  { key: 'categoria', description: 'Categoría (ej.: A, G1)' },
  { key: 'notas', description: 'Notas del turno' },
  { key: 'academia', description: 'Nombre de la academia' }
]

export const DEFAULT_APPOINTMENT_TEMPLATE = `Hola {nombre} 👋 Te confirmamos tu clase de manejo 🚗

📅 {dia}
🕐 {hora} a {hora_fin}
👤 Instructor: {instructor}
[[🚙 Vehículo: {vehiculo}]]
[[📝 {notas}]]

Si no podés venir, avisanos con tiempo así reprogramamos 🙏
[[{academia}]]`

const REMINDER_V1 = `Hola {nombre} 👋 Te recordamos que {cuando} tenés clase de manejo 🚗

🕐 {hora} a {hora_fin}
👤 Instructor: {instructor}
[[🚙 Vehículo: {vehiculo}]]

¡Te esperamos! 💪
[[{academia}]]`

export const LEGACY_REMINDER_TEMPLATES = [REMINDER_V1]

export const DEFAULT_EXAM_TEMPLATE = `Hola {nombre} 👋 Te confirmamos tu {actividad} 📝

📅 {dia}
🕐 {hora}
[[👤 Te acompaña: {instructor}]]
[[🚙 Vehículo: {vehiculo}]]
[[📌 {notas}]]

¡Mucha suerte! 🍀 Cualquier duda, escribinos.
[[{academia}]]`

export const DEFAULT_REMINDER_TEMPLATE = `Hola {nombre} 👋 Te recordamos que {cuando} tenés {actividad} 🚗

🕐 {hora} a {hora_fin}
👤 Instructor: {instructor}
[[🚙 Vehículo: {vehiculo}]]

¡Te esperamos! 💪
[[{academia}]]`

export const TEMPLATE_KINDS: Record<TemplateKind, { label: string; description: string; variables: { key: string; description: string }[] }> = {
  lesson: { label: 'Resumen de clase', description: 'Se manda después de cada clase, con las notas.', variables: TEMPLATE_VARIABLES },
  appointment: { label: 'Confirmación de clase', description: 'Se manda al agendar una clase.', variables: APPOINTMENT_VARIABLES },
  exam: { label: 'Confirmación de prueba', description: 'Se manda al agendar una prueba (teórico y práctico, o solo práctico).', variables: APPOINTMENT_VARIABLES },
  reminder: { label: 'Recordatorio', description: 'Se manda el día anterior a la clase o a la prueba.', variables: APPOINTMENT_VARIABLES },
  // se completan más abajo (sus variables se definen después)
  payment: { label: '', description: '', variables: [] },
  permit: { label: '', description: '', variables: [] },
  exam_passed: { label: '', description: '', variables: [] }
}

function durationLabel(min: number): string {
  if (min % 60 === 0) return min === 60 ? '1 hora' : `${min / 60} horas`
  if (min > 60) return `${Math.floor(min / 60)} h ${min % 60} min`
  return `${min} minutos`
}

export function activityLabel(a: Pick<Appointment, 'kind' | 'examMode'>): string {
  if (a.kind !== 'exam') return 'clase de manejo'
  return a.examMode === 'theory_practice' ? 'prueba teórica y práctica' : 'prueba práctica'
}

export function buildAppointmentContext(a: Pick<Appointment, 'date' | 'start' | 'duration' | 'instructorName' | 'vehicleName' | 'classTypeName' | 'categoryName' | 'notes'> & Partial<Pick<Appointment, 'kind' | 'examMode'>> & { firstName: string; lastName: string }, academy: string, today: string): Record<string, string> {
  return {
    nombre: a.firstName,
    apellido: a.lastName,
    dia: dayLabel(a.date),
    fecha: formatDate(a.date),
    cuando: relativeDayLabel(a.date, today),
    hora: a.start,
    hora_fin: endTime(a.start, a.duration),
    duracion: durationLabel(a.duration),
    instructor: a.instructorName ?? '',
    vehiculo: a.vehicleName ?? '',
    tipo: a.classTypeName ?? '',
    actividad: activityLabel({ kind: a.kind ?? 'class', examMode: a.examMode ?? null }),
    categoria: a.categoryName ?? '',
    notas: a.notes.trim(),
    academia: academy.trim()
  }
}

export function unknownVariablesFor(kind: TemplateKind, body: string): string[] {
  const known = new Set(TEMPLATE_KINDS[kind].variables.map((v) => v.key))
  return [...new Set([...body.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]).filter((k) => !known.has(k)))]
}

// ---------- Pagos y permisos ----------

export const PAYMENT_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'saldo', description: 'Lo que falta pagar (ej.: $ 2.400)' },
  { key: 'total', description: 'Total de las clases contratadas' },
  { key: 'pagado', description: 'Lo que ya pagó' },
  { key: 'academia', description: 'Nombre de la academia' }
]

export const PERMIT_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'categoria', description: 'Categoría del permiso (ej.: A)' },
  { key: 'vence', description: 'Fecha de vencimiento (dd/mm/aaaa)' },
  { key: 'cuando_vence', description: '"vence en 12 días", "vence hoy" o "venció hace 3 días"' },
  { key: 'academia', description: 'Nombre de la academia' }
]

export const DEFAULT_PAYMENT_TEMPLATE = `Hola {nombre} 👋 Te escribimos de la academia para recordarte que tenés un saldo pendiente de *{saldo}* 💳

Total de las clases: {total}
Ya pagaste: {pagado}

Cualquier duda, escribinos. ¡Gracias! 🙌
[[{academia}]]`

export const DEFAULT_PERMIT_TEMPLATE = `Hola {nombre} 👋 Te avisamos que tu permiso de práctica (categoría {categoria}) {cuando_vence}, el {vence} 📄

Para seguir con las clases vas a necesitar renovar el certificado médico. Si tenés dudas sobre el trámite, consultanos 🙏
[[{academia}]]`

TEMPLATE_KINDS.payment = { label: 'Recordatorio de pago', description: 'Se manda a los alumnos con saldo pendiente.', variables: PAYMENT_VARIABLES }
TEMPLATE_KINDS.permit = { label: 'Vencimiento de permiso', description: 'Se manda cuando el permiso de práctica está por vencer o venció.', variables: PERMIT_VARIABLES }

// ---------- Resultado de la prueba ----------

export const EXAM_PASSED_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'categoria', description: 'Categoría de la libreta (ej.: A, G1)' },
  { key: 'fecha', description: 'Fecha de la prueba (dd/mm/aaaa)' },
  { key: 'academia', description: 'Nombre de la academia' }
]

export const DEFAULT_EXAM_PASSED_TEMPLATE = `¡Felicitaciones, {nombre}! 🎉 Aprobaste la prueba[[ de la categoría {categoria}]] 🚗
Fue un gusto acompañarte en el camino. ¡Manejá con cuidado! 🙌
[[{academia}]]`

TEMPLATE_KINDS.exam_passed = { label: 'Felicitación por aprobar', description: 'Se manda cuando el alumno aprueba la prueba de manejo.', variables: EXAM_PASSED_VARIABLES }

/** Plantillas que vienen con la app: no se pueden borrar, solo restablecer a este texto. */
export const FACTORY_TEMPLATES: Record<TemplateKind, { name: string; body: string }> = {
  lesson: { name: 'Resumen de clase', body: DEFAULT_TEMPLATE },
  appointment: { name: 'Confirmación de turno', body: DEFAULT_APPOINTMENT_TEMPLATE },
  exam: { name: 'Confirmación de prueba', body: DEFAULT_EXAM_TEMPLATE },
  reminder: { name: 'Recordatorio', body: DEFAULT_REMINDER_TEMPLATE },
  payment: { name: 'Recordatorio de pago', body: DEFAULT_PAYMENT_TEMPLATE },
  permit: { name: 'Vencimiento de permiso', body: DEFAULT_PERMIT_TEMPLATE },
  exam_passed: { name: 'Felicitación', body: DEFAULT_EXAM_PASSED_TEMPLATE }
}

/** "$ 2.400" (sin decimales si no hacen falta). */
export function formatMoney(amount: number, currency = '$'): string {
  const abs = Math.abs(amount)
  const text = abs.toLocaleString('es-UY', { minimumFractionDigits: Number.isInteger(abs) ? 0 : 2, maximumFractionDigits: 2 })
  return `${amount < 0 ? '-' : ''}${currency} ${text}`
}

export function permitWhenLabel(daysLeft: number): string {
  if (daysLeft > 1) return `vence en ${daysLeft} días`
  if (daysLeft === 1) return 'vence mañana'
  if (daysLeft === 0) return 'vence hoy'
  return daysLeft === -1 ? 'venció ayer' : `venció hace ${-daysLeft} días`
}
