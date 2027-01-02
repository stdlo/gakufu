import { textThatFits } from '@gakufu/core'
import { withFields, type Song } from '@gakufu/song'
import { typedOver } from '../names.ts'
import { TypedField } from '../TypedField.tsx'
import type { Changed } from './songLine.ts'

// Changes the song, and says whether it could.
export type Change = (change: (song: Song) => Changed) => boolean

// The boxes for what a song is called and whose it is.
export function Names(props: {
  song: Song
  onChange: Change
  onRefused: (why: string) => void
}) {
  const { song, onChange, onRefused } = props
  const name = (fields: { title: string } | { artist: string | undefined }) =>
    onChange((song) => ({ song: withFields(song, fields), told: [] }))
  return (
    <>
      <TypedField
        label="Title"
        {...typedOver(song.title)}
        onTyped={(typed) => {
          if (typed) return name({ title: textThatFits('title', typed) })
          onRefused('A song needs a title.')
          return false
        }}
      />
      <TypedField
        label="Artist"
        value={song.artist ?? ''}
        onTyped={(typed) =>
          name({ artist: textThatFits('composer', typed) || undefined })
        }
      />
    </>
  )
}
