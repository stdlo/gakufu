import { useState } from 'react'
import { refresh, REFRESHING, useCanRefresh, wait } from './refreshing.ts'

// How long what came of it is said, in milliseconds. It may not hold later.
const SAID_FOR = 8000

// The row that brings the app up to date at once, and says how that
// ended.
export function RefreshLine() {
  const canRefresh = useCanRefresh()
  const [isBusy, setBusy] = useState(false)
  const [says, setSays] = useState<string>()
  if (!canRefresh) return null

  async function run() {
    setBusy(true)
    setSays(REFRESHING)
    const refreshed = await refresh()
    setSays(refreshed.says)
    setBusy(false)
    await wait(SAID_FOR)
    setSays((now) => (now === refreshed.says ? undefined : now))
  }

  return (
    <button
      type="button"
      className="setting"
      onClick={isBusy ? undefined : () => void run()}
    >
      <span>Sync now</span>
      <span className="detail" role="status">
        {says}
      </span>
    </button>
  )
}
