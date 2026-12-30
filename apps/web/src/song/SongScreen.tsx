import type { Song, Told } from '@gakufu/song'
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { saveNow, useUnsaved } from '../autosave.ts'
import { keepAwake } from '../awake.ts'
import { CommandList } from '../CommandList.tsx'
import { HelpEntries } from '../Help.tsx'
import { Help } from '../HelpPopover.tsx'
import { LineBox } from '../LineBox.tsx'
import { Options } from '../Options.tsx'
import { pressedBy, usePointer } from '../pointer.ts'
import { useScoreDress, useSettings } from '../settings.ts'
import { duplicateSong } from './changeSongs.ts'
import {
  CHORD_POPOVER,
  ChordPopover,
  nameHeld,
  type ChordHeld,
} from './ChordPopover.tsx'
import { instrumentFor, shapeOf } from './chordShapes.ts'
import {
  canUndo,
  changed,
  redone,
  typed,
  undone,
  withTextClosed,
  withTextOpen,
  type SongEditing,
} from './editing.ts'
import type { OpenSong } from './openSong.ts'
import { readSongLine, TRANSPOSE, type Changed } from './songLine.ts'
import { SongBar } from './SongBar.tsx'
import { songCommands } from './songCommands.ts'
import { SongSheet } from './SongSheet.tsx'
import { SongText } from './SongText.tsx'
import { SongTools } from './SongTools.tsx'
import { hush, playChord } from './sounding.ts'
import { THIS_SONG, ThisSong } from './ThisSong.tsx'
import { ToldBar } from './ToldBar.tsx'
import { turnSheet, useSteadyPlace } from './useSheet.ts'
import { useSongKeys } from './useSongKeys.ts'

function showPopover(id: string): void {
  document.getElementById(id)?.showPopover()
}

// A song, open to be played from: its sheet with what is used most over it, and
// the bars away once they are not wanted.
export function SongScreen(props: {
  open: OpenSong
  // What the reading of the sheet it was just made of left out or guessed.
  told: Told[]
  onToldClosed: () => void
}) {
  const { open } = props
  const editing = useSyncExternalStore(open.onChange, open.now)
  const { song, text } = editing
  const [held, setHeld] = useState<ChordHeld>()
  const [isReading, setReading] = useState(false)
  const [typing, setTyping] = useState<'commands' | 'line'>()
  // What was last said, until the next thing is done.
  const [notice, setNotice] = useState<string>()
  // What the last change could not take along, until it is closed. The same is
  // said once.
  const [left, setLeft] = useState<Told[]>([])
  const [saidOnce, setSaidOnce] = useState<string[]>([])
  const sheet = useRef<HTMLDivElement>(null)
  const { songSize, songShapes } = useSettings()
  const dress = useScoreDress()
  const isByTouch = usePointer() === 'touch'
  const isUnsaved = useUnsaved()
  useSteadyPlace(sheet)

  useEffect(() => {
    document.title = `${song.title} · Gakufu`
  }, [song.title])
  useEffect(() => keepAwake(), [])
  useEffect(() => hush, [])

  function edit(how: (editing: SongEditing) => SongEditing): boolean {
    const refusal = open.change(how)
    setNotice(refusal)
    return refusal === undefined
  }

  function change(how: (song: Song) => Changed) {
    // What it leaves is said of the song as it is before the change.
    const { told } = how(song)
    if (!edit((now) => changed(now, (song) => how(song).song))) return
    const fresh = told.filter(({ what }) => !saidOnce.includes(what))
    if (fresh.length === 0) return
    setSaidOnce([...saidOnce, ...fresh.map(({ what }) => what)])
    setLeft(fresh)
  }

  function undo() {
    if (canUndo(editing)) edit(undone)
    else setNotice('Nothing to undo.')
  }

  function redo() {
    if (editing.future.length > 0) edit(redone)
    else setNotice('Nothing to redo.')
  }

  function toggleText() {
    setReading(false)
    edit(text ? withTextClosed : withTextOpen)
  }

  function play(name: string) {
    const shown = shapeOf(song, name, instrumentFor(songShapes))
    if (shown) void playChord(shown).then(setNotice)
  }

  function hold(chord: ChordHeld, button: HTMLButtonElement) {
    setHeld(chord)
    // The popover stands under the button that has the keyboard.
    button.focus({ preventScroll: true })
    showPopover(CHORD_POPOVER)
    const name = nameHeld(song, chord)
    if (name !== undefined) play(name)
  }

  function turn(direction: 1 | -1) {
    if (sheet.current) turnSheet(sheet.current, direction)
  }

  async function duplicate() {
    try {
      const id = await duplicateSong(song)
      location.hash = `#/score/${encodeURIComponent(id)}`
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const toggleReading = () => setReading((reading) => !reading)
  const on = {
    undo,
    redo,
    toggleText,
    openLine() {
      // The line stands with the bars.
      setReading(false)
      setTyping('line')
    },
    openHelp: () => showPopover('help'),
  }
  const commands = songCommands({
    ...on,
    song,
    songSize,
    change,
    refuse: setNotice,
    read: toggleReading,
    showSong: () => showPopover(THIS_SONG),
    showOptions: () => showPopover('options'),
  })
  useSongKeys({
    ...on,
    turn,
    toggleReading,
    leave() {
      if (text) edit(withTextClosed)
      else setReading(false)
    },
    openCommands: () => setTyping('commands'),
  })

  // A tap on the sheet takes the bars away, and another brings them back. The
  // mouse only brings them back, since a click may be for selecting words.
  function onTap({ target }: React.MouseEvent) {
    const isOnControl =
      target instanceof Element &&
      target.closest('button, a, summary, form, .bar, .report') !== null
    if (isOnControl || getSelection()?.isCollapsed === false) return
    setNotice(undefined)
    setReading((reading) => !reading && pressedBy() === 'touch')
  }

  const size: CSSProperties & Record<'--size', string> = { '--size': songSize }
  const tools = (
    <SongTools
      song={song}
      onTranspose={(semitones) => {
        const { change: move } = TRANSPOSE.read(String(semitones), song)
        if (move) change(move)
      }}
    />
  )
  return (
    <div className="editor" data-help="song">
      <div className="song-work">
        <div
          className="song"
          ref={sheet}
          data-reading={isReading || undefined}
          style={size}
          onClick={onTap}
        >
          <div className="song-head">
            <SongBar
              title={song.title}
              artist={song.artist}
              canUndo={canUndo(editing)}
              canRedo={editing.future.length > 0}
              isTextOpen={text !== undefined}
              onUndo={undo}
              onRedo={redo}
              onText={toggleText}
              onRead={() => setReading(true)}
            />
            {!isByTouch && tools}
          </div>
          <div className="page" {...dress}>
            <SongSheet
              song={song}
              shapes={songShapes}
              held={held}
              onHold={hold}
              onPlay={play}
            />
          </div>
          <div className="song-foot">
            {isUnsaved && (
              <div className="report">
                <p className="problem" role="alert">
                  Not saved: the browser refused to store it.
                </p>
                <button onClick={() => void saveNow().catch(() => undefined)}>
                  Try again
                </button>
              </div>
            )}
            {props.told.length > 0 && (
              <ToldBar
                about="left out or changed."
                told={props.told}
                onClose={props.onToldClosed}
              />
            )}
            {left.length > 0 && (
              <ToldBar
                about="left alone."
                told={left}
                onClose={() => setLeft([])}
              />
            )}
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {typing === 'line' && (
              <LineBox
                read={(line) => {
                  const { says, change: made } = readSongLine(line, song)
                  return { says, run: made && (() => change(made)) }
                }}
                onRefused={setNotice}
                onClose={() => setTyping(undefined)}
              />
            )}
            {isByTouch && tools}
          </div>
        </div>
        {text && (
          <SongText
            text={text}
            note={
              // The sheet has the names that sound, and the song those that
              // are held.
              songShapes === 'piano' && song.capo
                ? `Chords here are as held over capo ${song.capo}.`
                : undefined
            }
            onType={(words) => edit((now) => typed(now, words))}
            onClose={toggleText}
          />
        )}
      </div>
      {typing === 'commands' && (
        <CommandList
          name="Commands"
          search="Search commands"
          rows={commands.map((command) => ({ command, keys: command.keys }))}
          onRun={(command, answer) => command.run(answer)}
          onClose={() => setTyping(undefined)}
        />
      )}
      <ChordPopover
        song={song}
        shapes={songShapes}
        held={held}
        onPlay={play}
        onChange={(how) => change((song) => ({ song: how(song), told: [] }))}
        onClose={() => setHeld(undefined)}
      />
      <ThisSong
        song={song}
        notice={notice}
        onChange={change}
        onDuplicate={() => void duplicate()}
        onNotice={setNotice}
        onCommands={() => setTyping('commands')}
      />
      <Help Entries={HelpEntries} />
      <Options standsUnder={THIS_SONG} />
    </div>
  )
}
