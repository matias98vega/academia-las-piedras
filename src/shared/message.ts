// Motor de plantillas de mensajes.
//
// Sintaxis:
//   {variable}        se reemplaza por su valor.
//   [[ ... ]]         bloque opcional: desaparece si alguna variable de adentro está vacía.
//
// Las variables disponibles están en TEMPLATE_VARIABLES; para sumar una nueva,
// agregala ahí y calculala en buildContext.

import { formatDate, formatScore } from './format'

export const TEMPLATE_VARIABLES: { key: string; description: string }[] = [
  { key: 'nombre', description: 'Nombre del alumno' },
  { key: 'apellido', description: 'Apellido del alumno' },
  { key: 'numero_clase', description: 'Número de la clase' },
  { key: 'fecha', description: 'Fecha de la clase (dd/mm/aaaa)' },
  { key: 'tipo', description: 'Tipo de clase (Normal, Evaluación, Pista…)' },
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
