import * as React from 'react'
import { cn } from '@/lib/utils'
import { useSettingsOrDefault } from '@/hooks/app-context'

// Números que ruedan como un cuentakilómetros: cada dígito es una tira 0…9 y otro 0 al final,
// que se corre hasta el nuevo valor. Sirve con cualquier texto ya formateado ("$ 43.900",
// "12", "68 %"): solo se animan los dígitos y el resto (signo, puntos, moneda) queda fijo.
// El 0 del final deja que un dígito llegue a 0 dando la vuelta hacia adelante (9 → 0, o el
// giro completo al aparecer), y al terminar se pasa sin que se note al 0 de arriba.

const STRIP = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
const STEP = 100 / STRIP.length
const DURATION = 700

function Digit({ value, delay, spin }: { value: number; delay: number; spin: boolean }) {
  // posición en la tira (0…10); al aparecer arranca en 0 y gira hasta el valor
  const [pos, setPos] = React.useState(spin ? 0 : value)
  const [animate, setAnimate] = React.useState(true)
  const posRef = React.useRef(pos)
  posRef.current = pos

  const first = React.useRef(true)
  React.useEffect(() => {
    const wasFirst = first.current
    first.current = false
    let target: number
    if (wasFirst) {
      if (!spin) return
      // al aparecer gira desde 0; el 0 da la vuelta entera hasta el 0 de abajo
      target = value === 0 ? 10 : value
    } else {
      const current = posRef.current === 10 ? 0 : posRef.current
      if (current === value) return
      // hacia el 0 sigue para adelante (…8, 9, 0) en vez de volver atrás
      target = value === 0 ? 10 : value
    }
    const id = requestAnimationFrame(() => {
      setAnimate(true)
      setPos(target)
    })
    return () => {
      cancelAnimationFrame(id)
      if (wasFirst) first.current = true // React en desarrollo monta dos veces: que la segunda también gire
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  // llegó al 0 de abajo: pasa al de arriba sin animar (se ven igual)
  function onEnd() {
    if (posRef.current !== 10) return
    setAnimate(false)
    setPos(0)
    requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)))
  }

  return (
    <span className="relative inline-block overflow-hidden" style={{ height: '1lh' }}>
      {/* da el ancho (con tabular-nums todos los dígitos miden igual) */}
      <span className="invisible">0</span>
      <span
        className="absolute inset-x-0 top-0 flex flex-col"
        onTransitionEnd={onEnd}
        style={{
          transform: `translateY(${-pos * STEP}%)`,
          transition: animate ? `transform ${DURATION}ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : 'none'
        }}
      >
        {STRIP.map((d, i) => (
          <span key={i} style={{ height: '1lh' }}>
            {d}
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * Muestra `value` y, cuando cambia, hace rodar los dígitos. La primera vez gira desde cero
 * (salvo `fromZero={false}`). Los dígitos se alinean desde la derecha, así "999" → "1.000"
 * corre bien las unidades. Se apaga en Configuración → Apariencia.
 */
export function RollingNumber({ value, className, fromZero = true }: { value: string | number; className?: string; fromZero?: boolean }) {
  const { rollingNumbers } = useSettingsOrDefault()
  const text = String(value)
  if (!rollingNumbers) return <span className={cn('tabular-nums', className)}>{text}</span>

  const chars = text.split('')
  const totalDigits = chars.filter((c) => /\d/.test(c)).length
  let digitIndex = 0
  return (
    <span className={cn('inline-flex tabular-nums', className)} aria-label={text}>
      <span aria-hidden className="inline-flex whitespace-pre">
        {chars.map((c, i) => {
          const key = chars.length - i // desde la derecha: el mismo dígito conserva su tira
          if (!/\d/.test(c)) return <span key={`s${key}`}>{c}</span>
          // de derecha a izquierda, con un leve escalonado
          const delay = (totalDigits - 1 - digitIndex++) * 25
          return <Digit key={key} value={Number(c)} delay={delay} spin={fromZero} />
        })}
      </span>
    </span>
  )
}
