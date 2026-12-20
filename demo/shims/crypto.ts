// node:crypto en la demo web. El PIN de la demo no protege nada real (los datos son de prueba y
// quedan en este navegador), así que alcanza con un hash rápido en lugar de scrypt.
import { DemoBuffer } from './buffer'

export function randomBytes(n: number): DemoBuffer {
  return DemoBuffer.from(crypto.getRandomValues(new Uint8Array(n)))
}

export function scryptSync(password: string, salt: Uint8Array, len: number): DemoBuffer {
  // FNV-1a encadenado sobre contraseña + sal: determinístico y suficiente para la demo
  const input = [...new TextEncoder().encode(password), ...salt]
  const out = new DemoBuffer(len)
  let h = 0x811c9dc5
  for (let i = 0; i < len; i++) {
    for (const b of input) h = Math.imul(h ^ b ^ i, 0x01000193) >>> 0
    out[i] = h & 0xff
  }
  return out
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]
  return d === 0
}

export default { randomBytes, scryptSync, timingSafeEqual }
