// Dónde está el servidor de licencias y con qué clave pública se verifican.
//
// Mientras estén vacíos, las licencias quedan APAGADAS: la app funciona exactamente como antes.
// Se completan una sola vez, al subir el servidor (ver server/README.md). Los dos son públicos:
// la clave privada, la que firma, queda solo en el servidor.
//
// Para probar contra otro servidor sin tocar este archivo: variables MAIN_VITE_LICENSE_URL y
// MAIN_VITE_LICENSE_PUBLIC_KEY (en un .env.local o en la terminal antes de `npm run dev`).

const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>

export const LICENSE_SERVER_URL: string = env.MAIN_VITE_LICENSE_URL ?? ''
export const LICENSE_PUBLIC_KEY: string = env.MAIN_VITE_LICENSE_PUBLIC_KEY ?? ''
