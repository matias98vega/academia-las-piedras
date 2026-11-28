import * as React from 'react'
import { useApp } from './app-context'

/** Carga datos y los vuelve a cargar cuando cambian las dependencias o se restaura un respaldo. */
export function useAsync<T>(fn: () => Promise<T>, deps: React.DependencyList): { data: T | undefined; loading: boolean; reload: () => void } {
  const { dataVersion } = useApp()
  const [data, setData] = React.useState<T>()
  const [loading, setLoading] = React.useState(true)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    let alive = true
    setLoading(true)
    fn()
      .then((d) => alive && setData(d))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, dataVersion])
  return { data, loading, reload: () => setTick((t) => t + 1) }
}
