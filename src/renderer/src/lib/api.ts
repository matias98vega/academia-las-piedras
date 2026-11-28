import type { Api } from '@shared/api'

/** Cliente tipado: api.studentsList({...}) → invoca al proceso principal. */
export const api = new Proxy({} as Api, {
  get: (_t, method: string) => (...args: unknown[]) => window.bridge.invoke(method, args)
}) as Api
