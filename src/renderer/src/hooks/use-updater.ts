import * as React from 'react'
import type { UpdaterStatus } from '@shared/types'
import { api } from '@/lib/api'

export function useUpdater(): UpdaterStatus {
  const [status, setStatus] = React.useState<UpdaterStatus>({ state: 'idle' })
  React.useEffect(() => {
    void api.updaterStatus().then(setStatus)
    return window.bridge.onUpdaterStatus(setStatus)
  }, [])
  return status
}
