import type { Song } from '@gakufu/song'
import { CommandList } from '../CommandList.tsx'
import { found } from '../finding.ts'
import { LineBox, type LineOffer } from '../LineBox.tsx'
import { useHasKeyboard } from '../pointer.ts'
import type { SongCommand } from './songCommands.ts'
import { readSongLine, type Changed } from './songLine.ts'

// What Enter would do with a command that the words so far may mean. One that
// asks has its answer typed after its word.
function offerOf(command: SongCommand): LineOffer {
  const { title, keys, typed, ask } = command
  return {
    row: { title, keys, typed },
    completed: typed ? `${typed} ` : title,
    read: () =>
      ask ? { says: ask } : { says: title, run: () => command.run('') },
    look: null,
  }
}

// Find for an open song: one line that everything done with the song is found
// on, and that a change is typed on with its number, as “capo 2”. With no
// keyboard but the screen's it is a list over the page.
export function SongFind(props: {
  commands: SongCommand[]
  song: Song
  onChange: (how: (song: Song) => Changed) => void
  onRefused: (why: string) => void
  onClose: () => void
}) {
  const { commands, song, onChange, onClose } = props
  if (!useHasKeyboard()) {
    return (
      <CommandList<SongCommand>
        name="Find"
        search="Find"
        find={(text, asking) =>
          asking
            ? []
            : found(commands, text).map((command) => ({
                thing: command,
                row: { title: command.title, keys: command.keys },
                asks: command.ask,
              }))
        }
        onRun={(command, answer) => command.run(answer)}
        onClose={onClose}
      />
    )
  }
  return (
    <div className="over-page">
      <LineBox
        read={(line) => {
          const { says, change, isWhole } = readSongLine(line, song)
          return {
            says,
            run: change && (() => onChange(change)),
            isWhole,
            offers: isWhole ? [] : found(commands, line).map(offerOf),
          }
        }}
        onRefused={props.onRefused}
        onClose={onClose}
      />
    </div>
  )
}
