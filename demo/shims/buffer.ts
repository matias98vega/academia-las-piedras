// Lo mínimo de Buffer para la demo web (lo usa el PIN del Repo: Buffer.from(hex) y .toString('hex')).
// @ts-expect-error: Buffer.from(texto, "hex") no tiene la firma de Uint8Array.from
export class DemoBuffer extends Uint8Array {
  static from(value: string | ArrayLike<number>, enc?: string): DemoBuffer {
    if (typeof value === 'string') {
      if (enc === 'hex') return new DemoBuffer((value.match(/../g) ?? []).map((h) => parseInt(h, 16)))
      return new DemoBuffer(new TextEncoder().encode(value))
    }
    return new DemoBuffer(Array.from(value))
  }
  override toString(enc?: string): string {
    if (enc === 'hex') return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join('')
    return new TextDecoder().decode(this)
  }
}
