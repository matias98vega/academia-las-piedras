import * as React from 'react'

/**
 * Devuelve el último valor que no fue null.
 *
 * Los diálogos se abren con `open={!!algo}` y muestran datos de `algo`. Al cerrar, `algo` pasa a
 * null enseguida, pero la animación de salida todavía dura un instante: si el contenido se arma
 * con `algo`, el título y el texto desaparecen antes y el cuadro cambia de tamaño mientras se va.
 * Con esto, el diálogo sigue mostrando lo último hasta terminar de cerrarse.
 */
export function useSticky<T>(value: T | null | undefined): T | null {
  const ref = React.useRef<T | null>(value ?? null)
  if (value !== null && value !== undefined) ref.current = value
  return ref.current
}
