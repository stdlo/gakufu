import type { Content } from '@gakufu/place'
import { useState } from 'react'
import { keepLinked, type Named } from './db.ts'

// The bar over a score or a song that was opened from a link, with the way to
// keep it, since nothing is stored until that is asked for. It says nothing the
// link says: a title among the app's own words could pass for them.
export function LinkedBar(props: {
  id: string
  alreadyThere: Named | undefined
  // What is to be kept, as it is shown now.
  onKeep: () => Content
}) {
  const { id } = props
  const [alreadyThere, setAlreadyThere] = useState(props.alreadyThere)
  const [state, setState] = useState<'offered' | 'keeping' | 'refused'>(
    'offered',
  )

  // The score then opens from the library, in the link's place, so that a
  // reload or the Back button does not bring the link up again. When the
  // library has got one like it since the bar last said so, as from another
  // tab, the bar says that first.
  async function keep() {
    setState('keeping')
    try {
      const { keptAs, found } = await keepLinked(
        props.onKeep(),
        alreadyThere?.id,
      )
      if (keptAs) {
        location.replace(`#/score/${encodeURIComponent(keptAs)}`)
        return
      }
      setAlreadyThere(found)
      setState('offered')
    } catch {
      setState('refused')
    }
  }

  return (
    <div className="report offers" role="region" aria-label="From a link">
      <p>
        From a link. Not saved here.
        {alreadyThere &&
          (alreadyThere.id === id
            ? ' Already in your library.'
            : ' Your library has one of this title.')}
        {state === 'refused' && (
          <span className="problem" role="alert">
            {' '}
            The browser refused to store it. Save a copy.
          </span>
        )}
      </p>
      <div className="choices">
        <button disabled={state === 'keeping'} onClick={() => void keep()}>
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
