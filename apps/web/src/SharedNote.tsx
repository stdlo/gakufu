import type { Score } from '@gakufu/core'
import { saveCopy } from './download.ts'
import type { SharedAs } from './sharing.ts'

// What came of “Share a link”, wherever it was pressed: how long the link is,
// the link itself when it is to be copied by hand, or why there is none and
// the file that can be sent in its place.
export function SharedNote(props: {
  shared: SharedAs
  score: Score
  onClose: () => void
}) {
  const { text, link, isRefused } = props.shared
  return (
    <div className="report offers" role={isRefused ? 'alert' : 'status'}>
      <p className={isRefused ? 'problem' : undefined}>{text}</p>
      <div className="choices">
        {isRefused && (
          <button onClick={() => saveCopy(props.score)}>Save a copy</button>
        )}
        <button onClick={props.onClose}>Close</button>
      </div>
      {link && (
        <input
          readOnly
          autoFocus
          aria-label="Link"
          value={link}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  )
}
