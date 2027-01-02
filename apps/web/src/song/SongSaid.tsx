import type { Song, Told } from '@gakufu/song'
import { saveNow } from '../autosave.ts'
import { SharedNote } from '../SharedNote.tsx'
import type { SharedAs } from '../sharing.ts'
import { saveSongCopy } from './songFiles.ts'
import { ToldBar } from './ToldBar.tsx'

// What is said of a song at its foot: what was not kept of it, what came of giving
// it away, and what was last done.
export function SongSaid(props: {
  song: Song
  isUnsaved: boolean
  told: Told[]
  onToldClosed: () => void
  left: { about: string; told: Told[] } | undefined
  onLeftClosed: () => void
  sharedAs: SharedAs | undefined
  onSharedClosed: () => void
  notice: string | undefined
}) {
  const { song, told, left, sharedAs, notice } = props
  return (
    <>
      {props.isUnsaved && (
        <div className="report">
          <p className="problem" role="alert">
            Not saved: the browser refused to store it.
          </p>
          <button onClick={() => void saveNow().catch(() => undefined)}>
            Try again
          </button>
        </div>
      )}
      {told.length > 0 && (
        <ToldBar
          about="left out or changed."
          told={told}
          onClose={props.onToldClosed}
        />
      )}
      {left && <ToldBar {...left} onClose={props.onLeftClosed} />}
      {sharedAs && (
        <SharedNote
          shared={sharedAs}
          onSaveCopy={() => saveSongCopy(song)}
          onClose={props.onSharedClosed}
        />
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
    </>
  )
}
