// Lo poco de node:path que usa la base (Store) en la demo web.
const path = {
  dirname: (p: string) => p.replace(/\/[^/]*$/, '') || '/',
  join: (...parts: string[]) => parts.join('/').replace(/\/+/g, '/'),
  extname: (p: string) => (/\.[^./]+$/.exec(p)?.[0] ?? '')
}
export default path
export const { dirname, join, extname } = path
