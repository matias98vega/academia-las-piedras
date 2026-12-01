import * as React from 'react'
import { Link } from 'react-router-dom'
import '@fontsource/caveat/400.css'
import '@fontsource/caveat/700.css'
import '@fontsource/kalam/400.css'
import '@fontsource/kalam/700.css'
import '@fontsource/patrick-hand/400.css'
import type { Appointment } from '@shared/types'
import { addDays, endTime, toMinutes, WEEKDAYS, weekdayIndex } from '@shared/agenda'
import { formatCi, todayIso } from '@shared/format'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useApp } from '@/hooks/app-context'
import { PageHeader } from '@/components/layout'
import { PageSkeleton } from '@/components/page-skeleton'
import { TOGGLE_ON_PRIMARY, ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

/** Colores de marcador de pizarra. */
const INK = { black: '#23262b', blue: '#1d4ea3', red: '#c3292e', green: '#17773a' }

/** Letras manuscritas para probar (se recuerda la elegida en esta compu). */
const FONTS = {
  caveat: { label: 'Caveat', family: '"Caveat", cursive', size: 30, title: 46 },
  kalam: { label: 'Kalam', family: '"Kalam", cursive', size: 22, title: 34 },
  patrick: { label: 'Patrick Hand', family: '"Patrick Hand", cursive', size: 25, title: 38 }
} as const
type FontId = keyof typeof FONTS
const FONT_KEY = 'pizarra.letra'

function readFont(): FontId {
  try {
    const v = localStorage.getItem(FONT_KEY)
    if (v && v in FONTS) return v as FontId
  } catch {
    /* sin almacenamiento: la de siempre */
  }
  return 'caveat'
}

/** Una fila de la pizarra: el alumno con su próxima clase y su próxima prueba. */
interface BoardRow {
  ci: string
  name: string
  lesson: Appointment | null
  exam: Appointment | null
}

/** Agrupa los turnos que vienen por alumno y se queda con el primero de cada tipo. Ordena por el más cercano. */
function boardRows(list: Appointment[]): BoardRow[] {
  const byCi = new Map<string, BoardRow>()
  for (const a of list) {
    const row = byCi.get(a.studentCi) ?? { ci: a.studentCi, name: a.studentName, lesson: null, exam: null }
    if (a.kind === 'exam') row.exam ??= a
    else row.lesson ??= a
    byCi.set(a.studentCi, row)
  }
  const first = (r: BoardRow) => [r.lesson, r.exam].filter(Boolean).map((a) => `${a!.date} ${a!.start}`).sort()[0]
  return [...byCi.values()].sort((a, b) => first(a).localeCompare(first(b)))
}

/** Como se escribe a mano: "Hoy 9:30", "Mañana 14:00", "Jue 4/12 10:00". */
function handDate(a: Appointment, today: string): string {
  const hour = a.start.replace(/^0/, '')
  if (a.date === today) return `Hoy ${hour}`
  if (a.date === addDays(today, 1)) return `Mañana ${hour}`
  const [, m, d] = a.date.split('-').map(Number)
  const wd = WEEKDAYS[weekdayIndex(a.date)].slice(0, 3)
  return `${wd[0].toUpperCase()}${wd.slice(1)} ${d}/${m} ${hour}`
}

/** Una raya hecha a mano (un poco torcida, distinta en cada fila). */
function MarkerLine({ seed, color, width = 2, className }: { seed: number; color: string; width?: number; className?: string }) {
  const r = (n: number) => ((Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
  const y = (n: number) => (2 + r(n) * 4).toFixed(2)
  const d = `M0.5 ${y(1)} C 25 ${y(2)}, 45 ${y(3)}, 62 ${y(4)} S 90 ${y(5)}, 99.5 ${y(6)}`
  return (
    <svg viewBox="0 0 100 8" preserveAspectRatio="none" className={cn('block h-2 w-full', className)} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.85} />
    </svg>
  )
}

/** Un marcador apoyado en la bandeja de la pizarra. */
function Marker({ color, className }: { color: string; className?: string }) {
  return (
    <span className={cn('flex h-3.5 items-stretch drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]', className)} aria-hidden>
      <span className="w-3 rounded-l-sm" style={{ background: color }} />
      <span className="w-20 bg-gradient-to-b from-white to-zinc-200" />
      <span className="w-2.5 rounded-r-full" style={{ background: color }} />
    </span>
  )
}

/**
 * Pizarra: la misma vista que la pizarra de la pared de la academia (nombre, cédula y la próxima
 * clase y prueba de cada alumno), escrita como con marcadores.
 */
export function WhiteboardPage() {
  const { dataVersion } = useApp()
  const [list, setList] = React.useState<Appointment[] | null>(null)
  const [font, setFont] = React.useState<FontId>(readFont)
  const today = todayIso()

  React.useEffect(() => {
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    void api.appointmentsList({ from: today, to: addDays(today, 366) }).then((l) =>
      // lo que viene: agendado y que todavía no terminó
      setList(l.filter((a) => a.status === 'scheduled' && (a.date > today || toMinutes(endTime(a.start, a.duration)) > nowMin)))
    )
  }, [dataVersion, today])

  function chooseFont(v: string) {
    if (!v) return
    setFont(v as FontId)
    try {
      localStorage.setItem(FONT_KEY, v)
    } catch {
      /* no se recuerda, no pasa nada */
    }
  }

  if (!list) return <PageSkeleton />
  const rows = boardRows(list)
  const f = FONTS[font]
  const [, m, d] = today.split('-').map(Number)
  const wd = WEEKDAYS[weekdayIndex(today)]

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-8 py-8">
      <PageHeader
        title="Pizarra"
        description="Las próximas clases y pruebas de cada alumno, como en la pizarra de la pared."
        actions={
          <ToggleGroup type="single" variant="outline" size="sm" value={font} onValueChange={chooseFont} aria-label="Letra">
            {(Object.keys(FONTS) as FontId[]).map((id) => (
              <ToggleGroupItem key={id} value={id} className={cn('px-3', TOGGLE_ON_PRIMARY)} style={{ fontFamily: FONTS[id].family, fontSize: FONTS[id].size * 0.6 }}>
                {FONTS[id].label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />

      {/* marco de aluminio */}
      <div className="animate-fade rounded-[14px] bg-gradient-to-b from-zinc-200 via-zinc-100 to-zinc-300 p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.15),0_12px_32px_-12px_rgba(0,0,0,0.35)] ring-1 ring-zinc-400/60 dark:from-zinc-400 dark:via-zinc-300 dark:to-zinc-500">
        {/* superficie blanca, con algún rastro de lo borrado */}
        <div
          className="relative min-h-[420px] rounded-md px-10 pt-8 pb-12 shadow-[inset_0_1px_3px_rgba(0,0,0,0.12)]"
          style={{
            fontFamily: f.family,
            fontSize: f.size,
            lineHeight: 1.25,
            color: INK.black,
            background:
              'radial-gradient(ellipse 30% 12% at 72% 38%, rgba(120,130,140,0.06), transparent 70%), radial-gradient(ellipse 22% 9% at 24% 78%, rgba(60,90,160,0.05), transparent 70%), linear-gradient(115deg, #ffffff 0%, #f7f9fa 45%, #ffffff 55%, #f2f4f5 100%)'
          }}
        >
          <div className="mb-6 flex items-end justify-between gap-6">
            <div className="w-fit">
              <h2 className="font-bold" style={{ fontSize: f.title, lineHeight: 1.05 }}>
                Próximas clases y pruebas
              </h2>
              <MarkerLine seed={99} color={INK.red} width={3} className="mt-0.5 -rotate-[0.6deg]" />
            </div>
            <span className="-rotate-2 whitespace-nowrap" style={{ color: INK.blue }}>
              {wd[0].toUpperCase() + wd.slice(1)} {d}/{m}
            </span>
          </div>

          {rows.length === 0 ? (
            <p className="py-16 text-center" style={{ color: INK.blue }}>
              No hay clases ni pruebas agendadas.
            </p>
          ) : (
            <div className="flex flex-col">
              {/* encabezado */}
              <div className="grid grid-cols-[1.7fr_1fr_1.3fr_1.3fr] gap-6 font-bold" style={{ color: INK.black }}>
                <span>Nombre</span>
                <span>C.I.</span>
                <span style={{ color: INK.green }}>Clase</span>
                <span style={{ color: INK.red }}>Prueba</span>
              </div>
              <MarkerLine seed={7} color={INK.black} width={2.5} className="mb-1" />

              {rows.map((r, i) => (
                <div key={r.ci} style={{ transform: `rotate(${(((i * 37) % 7) - 3) * 0.08}deg)` }}>
                  <div className="grid grid-cols-[1.7fr_1fr_1.3fr_1.3fr] items-baseline gap-6 py-1">
                    <Link to={`/alumnos/${r.ci}`} className="truncate decoration-2 underline-offset-4 hover:underline" style={{ color: INK.blue }}>
                      {r.name}
                    </Link>
                    <span className="tabular-nums">{formatCi(r.ci)}</span>
                    <span style={{ color: INK.green }}>{r.lesson ? handDate(r.lesson, today) : <span className="opacity-40">—</span>}</span>
                    <span style={{ color: INK.red }}>{r.exam ? handDate(r.exam, today) : <span className="opacity-40">—</span>}</span>
                  </div>
                  {i < rows.length - 1 && <MarkerLine seed={i + 1} color="#9aa1a8" width={1} className="opacity-60" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* bandeja con los marcadores */}
        <div className="relative mx-6 mt-2 flex h-5 items-center justify-end gap-3 rounded-b-md bg-gradient-to-b from-zinc-300 to-zinc-400 px-6 shadow-inner dark:from-zinc-500 dark:to-zinc-600">
          <Marker color={INK.black} className="-rotate-1" />
          <Marker color={INK.blue} />
          <Marker color={INK.red} className="rotate-1" />
          <Marker color={INK.green} />
        </div>
      </div>
    </div>
  )
}
