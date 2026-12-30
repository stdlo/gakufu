import type { Reading } from './useReading.ts'

function statusOf({ titles, progress }: Reading): string {
  if (!progress) return 'Cutting the pages…'
  if (progress.kind === 'fetching') return 'Fetching the reader…'
  const at = `${progress.piece + 1} of ${titles.length}`
  if (progress.kind === 'finding') return `Finding the staves: ${at}…`
  return `Reading ${at}: ${titles[progress.piece]}…`
}

// How far a reading of pieces is.
export function ReadingStatus(props: { reading: Reading }) {
  const { progress } = props.reading
  return (
    <>
      <p role="status">{statusOf(props.reading)}</p>
      {progress?.kind === 'fetching' && (
        <progress aria-label="How much is fetched" value={progress.share} />
      )}
    </>
  )
}
