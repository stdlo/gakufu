import { NEWER_IS_READY, putOff, useUpdate } from './updates.ts'

// Says that a newer Gakufu is ready, with the reload that shows it, and
// when the open score can't be stored first, says so.
export function UpdateNotice() {
  const update = useUpdate()
  if (!update.isReady || update.isPutOff) return null
  return (
    <p className="update" data-lies-over="notice" role="status">
      {update.isRefused
        ? 'Not reloaded: the score could not be saved.'
        : NEWER_IS_READY}{' '}
      <button onClick={update.reload}>Reload</button>
      <button onClick={putOff}>Later</button>
    </p>
  )
}
