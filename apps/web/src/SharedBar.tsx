import { useState } from 'react'
import { keepScore, type Stored } from './db.ts'
import { getEditor, useEditor } from './store.ts'

// A score that was opened from a link and is not in the library.
export type Shared = {
  // The library's own score with the same id or the same title, if any.
  alreadyThere: Stored | undefined
}

// The bar over a score that was opened from a link: whose it looks to be, and
// the way to keep it, since nothing is stored until that is asked for.
export function SharedBar(props: { shared: Shared }) {
  const { alreadyThere } = props.shared
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const id = useEditor((editor) => editor.score.id)
  const [isRefused, setRefused] = useState(false)

  // The score then opens from the library, in the link's place, so that a
  // reload or the Back button does not bring the link up again.
  async function keep() {
    try {
      const id = await keepScore(getEditor().score)
      location.replace(`#/score/${encodeURIComponent(id)}`)
    } catch {
      setRefused(true)
    }
  }

  return (
    <div className="report offers" role="region" aria-label="From a link">
      <p>
        “{title}”{composer && ` by ${composer}`} is from a link and is not saved
        here.
        {alreadyThere &&
          (alreadyThere.id === id
            ? ' Your library already has this score.'
            : ' Your library already has a score of this title.')}
        {isRefused && (
          <span className="problem" role="alert">
            {' '}
            The browser refused to store it. Save a copy to keep it as a file.
          </span>
        )}
      </p>
      <div className="choices">
        <button onClick={() => void keep()}>
          {alreadyThere ? 'Keep as a copy' : 'Keep in my library'}
        </button>
        {alreadyThere && (
          <button
            onClick={() => {
              location.hash = `#/score/${encodeURIComponent(alreadyThere.id)}`
            }}
          >
            Open mine
          </button>
        )}
      </div>
    </div>
  )
}
