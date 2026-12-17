// Dónde está el servidor de licencias y con qué clave pública se verifican.
//
// Los dos son públicos: la clave privada, la que firma, queda solo en el servidor (secreto
// LICENSE_PRIVATE_KEY de Cloudflare). Si se cambia el par de claves, hay que publicar una versión
// con la pública nueva (ver server/README.md).
//
// La app instalada usa siempre las licencias. En modo desarrollo quedan apagadas (la app funciona
// como siempre), salvo que se configure un servidor con las variables MAIN_VITE_LICENSE_URL y
// MAIN_VITE_LICENSE_PUBLIC_KEY (en un .env.local o en la terminal antes de `npm run dev`).

const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>

const SERVER_URL = 'https://academia-licencias.matias98vega.workers.dev'
const PUBLIC_KEY = 'MCowBQYDK2VwAyEAIgujweqOMuE4SrJM5Q6LOQmiX2+ST2WSuy9Gu7beYNg='

export const LICENSE_SERVER_URL: string = env.MAIN_VITE_LICENSE_URL || SERVER_URL
export const LICENSE_PUBLIC_KEY: string = env.MAIN_VITE_LICENSE_PUBLIC_KEY || PUBLIC_KEY
/** En desarrollo, las licencias solo se prenden si se configuró un servidor con las variables. */
export const LICENSE_IN_DEV = Boolean(env.MAIN_VITE_LICENSE_URL)
