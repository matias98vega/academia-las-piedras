import * as React from 'react'
import { sanitizeCiInput, sanitizeNumberInput, sanitizePhoneInput, formatCi } from '@shared/format'
import { Input } from '@/components/ui/input'

type BaseProps = Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string
  onValueChange: (v: string) => void
}

/** Campo numérico que no deja escribir letras. decimals permite "2,5". */
export function NumberInput({ value, onValueChange, decimals = false, ...props }: BaseProps & { decimals?: boolean }) {
  return (
    <Input
      {...props}
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={value}
      onChange={(e) => onValueChange(sanitizeNumberInput(e.target.value, decimals))}
    />
  )
}

/** Cédula: solo dígitos, puntos y guion; al salir del campo se formatea (1.234.567-8). */
export function CiInput({ value, onValueChange, onBlur, ...props }: BaseProps) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => onValueChange(sanitizeCiInput(e.target.value))}
      onBlur={(e) => {
        onValueChange(formatCi(value))
        onBlur?.(e)
      }}
    />
  )
}

/** Celular: solo dígitos, espacios, guiones y "+" al principio. */
export function PhoneInput({ value, onValueChange, ...props }: BaseProps) {
  return (
    <Input
      {...props}
      type="tel"
      inputMode="tel"
      autoComplete="off"
      value={value}
      onChange={(e) => onValueChange(sanitizePhoneInput(e.target.value))}
    />
  )
}

/** Nombres: sin números. */
export function NameInput({ value, onValueChange, ...props }: BaseProps) {
  return <Input {...props} type="text" value={value} onChange={(e) => onValueChange(e.target.value.replace(/\d/g, ''))} />
}
