import * as React from 'react'
import { cn } from '@/lib/utils'

// Números que ruedan como un cuentakilómetros: cada dígito es una tira del 0 al 9 que se corre
// hasta el nuevo valor. Sirve con cualquier texto ya formateado ("$ 43.900", "12", "68 %"):
// solo se animan los dígitos y el resto (signo, puntos, moneda) queda fijo.

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

function Digit({ value, delay }: { value: number; delay: number }) {
  return (
    <span className="relative inline-block overflow-hidden" style={{ height: '1lh' }}>
      {/* da el ancho (con tabular-nums todos los dígitos miden igual) */}
      <span className="invisible">0</span>
      <span
        className="absolute inset-x-0 top-0 flex flex-col"
        style={{
          transform: `translateY(${-value * 10}%)`,
          transition: `transform 700ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} style={{ height: '1lh' }}>
            {d}
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * Muestra `value` y, cuando cambia, hace rodar los dígitos. La primera vez arranca de cero
 * (salvo `fromZero={false}`). Los dígitos se alinean desde la derecha, así "999" → "1.000"
 * corre bien las unidades.
 */
export function RollingNumber({ value, className, fromZero = true }: { value: string | number; className?: string; fromZero?: boolean }) {
  const text = String(value)
  const [shown, setShown] = React.useState(() => (fromZero ? text.replace(/\d/g, '0') : text))
  React.useEffect(() => {
    if (shown === text) return
    // un cuadro después, para que la tira arranque desde donde estaba
    const id = requestAnimationFrame(() => setShown(text))
    return () => cancelAnimationFrame(id)
  }, [text, shown])

  // si cambió la cantidad de caracteres, la tira nueva se arma con el texto nuevo pero los
  // dígitos que ya estaban conservan su posición (se cuentan desde la derecha)
  const chars = text.split('')
  const from = shown.padStart(chars.length, ' ').slice(-chars.length)
  let digitIndex = 0
  const totalDigits = chars.filter((c) => /\d/.test(c)).length
  return (
    <span className={cn('inline-flex tabular-nums', className)} aria-label={text}>
      <span aria-hidden className="inline-flex whitespace-pre">
        {chars.map((c, i) => {
          const key = chars.length - i // desde la derecha
          if (!/\d/.test(c)) return <span key={key}>{c}</span>
          const current = /\d/.test(from[i]) ? Number(from[i]) : 0
          // de derecha a izquierda, con un leve escalonado
          const delay = (totalDigits - 1 - digitIndex++) * 25
          return <Digit key={key} value={shown === text ? Number(c) : current} delay={delay} />
        })}
      </span>
    </span>
  )
}
