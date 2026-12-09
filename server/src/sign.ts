// Firma de licencias con Ed25519 (WebCrypto, disponible en Cloudflare Workers y en Node).

import { base64UrlEncode, encodePayload, type LicensePayload } from '../../src/shared/license'

let cached: { pem: string; key: CryptoKey } | null = null

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/\s+/g, ''))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function privateKey(pkcs8Base64: string): Promise<CryptoKey> {
  if (cached?.pem === pkcs8Base64) return cached.key
  if (!pkcs8Base64) throw new Error('Falta LICENSE_PRIVATE_KEY en el servidor.')
  const key = await crypto.subtle.importKey('pkcs8', fromBase64(pkcs8Base64), { name: 'Ed25519' }, false, ['sign'])
  cached = { pem: pkcs8Base64, key }
  return key
}

/** "datos.firma": lo que se guarda en la app. */
export async function signLicense(payload: LicensePayload, pkcs8Base64: string): Promise<string> {
  const signed = encodePayload(payload)
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, await privateKey(pkcs8Base64), new TextEncoder().encode(signed))
  return `${signed}.${base64UrlEncode(new Uint8Array(sig))}`
}
