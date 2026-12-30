import type { Song, Told } from '@gakufu/song'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { keepAwake } from '../awake.ts'
import { CommandList } from '../CommandList.tsx'
import { HelpEntries } from '../Help.tsx'
import { Help } from '../HelpPopover.tsx'
import { isCovered } from '../leaving.ts'
import { LineBox } from '../LineBox.tsx'
import { Options } from '../Options.tsx'
import { pressedBy, usePointer } from '../pointer.ts'
import { useScoreDress, useSettings } from '../settings.ts'
import type { StoredSong } from '../stored.ts'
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
  opened,
  redone,
  typed,
  undone,
  withTextClosed,
  withTextOpen,
} from './editing.ts'
import { readSongLine, TRANSPOSE, type Changed } from './songLine.ts'
import { SongBar } from './SongBar.tsx'
import { songCommands } from './songCommands.ts'
import { SongSheet } from './SongSheet.tsx'
import { SongText } from './SongText.tsx'
import { SongTools } from './SongTools.tsx'
import { hush, playChord } from './sounding.ts'
import { THIS_SONG, ThisSong } from './ThisSong.tsx'
import { ToldBar } from './ToldBar.tsx'
import { useSaving } from './useSaving.ts'
import { turnSheet, useSteadyPlace } from './useSheet.ts'

// The keys that turn the page. A pedal sends the arrows or the page keys.
const TURNS: Record<string, 1 | -1> = {
  PageDown: 1,
  ArrowRight: 1,
  ArrowDown: 1,
  ' ': 1,
  PageUp: -1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  )
}

function showPopover(id: string): void {
  document.getElementById(id)?.showPopover()
}

// A song, open to be played from: its sheet with what is used most over it, and
// the bars away once they are not wanted.
export function SongScreen(props: {
  stored: StoredSong
  // What the reading of the sheet it was just made of left out or guessed.
  told: Told[]
  onToldClosed: () => void
}) {
  const [editing, setEditing] = useState(() => {
    const begun = opened(props.stored.song)
    // A song with no words yet is opened to be typed.
    return begun.song.sections.length === 0 ? withTextOpen(begun) : begun
  })
  const { song, text } = editing
  const [held, setHeld] = useState<ChordHeld>()
  const [isAway, setAway] = useState(false)
  const [open, setOpen] = useState<'commands' | 'line'>()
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
  const { isUnsaved, saveAgain } = useSaving(song)
  useSteadyPlace(sheet)

  useEffect(() => {
    document.title = `${song.title} · Gakufu`
  }, [song.title])
  useEffect(() => keepAwake(), [])
  useEffect(() => hush, [])

  function change(how: (song: Song) => Changed) {
    setNotice(undefined)
    // What it leaves is said of the song as it is before the change.
    const { told } = how(song)
    const fresh = told.filter(({ what }) => !saidOnce.includes(what))
    if (fresh.length > 0) {
      setSaidOnce([...saidOnce, ...fresh.map(({ what }) => what)])
      setLeft(fresh)
    }
    setEditing((now) => changed(now, (song) => how(song).song))
  }

  function undo() {
    if (!canUndo(editing)) return setNotice('Nothing to undo.')
    setNotice(undefined)
    setEditing(undone(editing))
  }

  function redo() {
    if (editing.future.length === 0) return setNotice('Nothing to redo.')
    setNotice(undefined)
    setEditing(redone(editing))
  }

  function toggleText() {
    setAway(false)
    setEditing((now) => (now.text ? withTextClosed(now) : withTextOpen(now)))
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

  const commands = songCommands({
    song,
    songSize,
    change,
    undo,
    redo,
    toggleText,
    refuse: setNotice,
    read: () => setAway((away) => !away),
    typeLine: () => setOpen('line'),
    showSong: () => showPopover(THIS_SONG),
    showOptions: () => showPopover('options'),
    showHelp: () => showPopover('help'),
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { key, target } = event
      if (event.altKey || isCovered()) return
      if (key === 'Escape') {
        if (text) setEditing(withTextClosed)
        else setAway(false)
        return
      }
      if (isTyping(target)) return
      const letter = key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (letter === 'k') setOpen('commands')
        else if (letter === 'z' && event.shiftKey) redo()
        else if (letter === 'z') undo()
        else return
        event.preventDefault()
        return
      }
      const isOnButton =
        target instanceof Element &&
        target.closest('button, a, summary') !== null
      const direction = key === ' ' && isOnButton ? undefined : TURNS[key]
      if (direction && sheet.current) turnSheet(sheet.current, direction)
      else if (letter === 'u') {
        if (event.shiftKey) redo()
        else undo()
      } else if (letter === 'e') toggleText()
      else if (letter === 'r') setAway((away) => !away)
      else if (key === ':') setOpen('line')
      else if (key === 'F1' || key === '?') showPopover('help')
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // A tap on the sheet takes the bars away, and another brings them back. The
  // mouse only brings them back, since a click may be for selecting words.
  function onTap({ target }: React.MouseEvent) {
    const isOnControl =
      target instanceof Element &&
      target.closest('button, a, summary, form, .bar, .report') !== null
    if (isOnControl || getSelection()?.isCollapsed === false) return
    setNotice(undefined)
    setAway((away) => !away && pressedBy() === 'touch')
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
      <div className="song-work" data-text={text ? '' : undefined}>
        <div
          className="song"
          ref={sheet}
          data-away={isAway || undefined}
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
              onRead={() => setAway(true)}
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
                <button onClick={saveAgain}>Try again</button>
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
            {open === 'line' && (
              <LineBox
                read={(line) => {
                  const { says, change: made } = readSongLine(line, song)
                  return { says, run: made && (() => change(made)) }
                }}
                onRefused={setNotice}
                onClose={() => setOpen(undefined)}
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
            onType={(words) => setEditing((now) => typed(now, words))}
            onClose={toggleText}
          />
        )}
      </div>
      {open === 'commands' && (
        <CommandList
          name="Commands"
          search="Search commands"
          rows={commands.map((command) => ({ command, keys: command.keys }))}
          onRun={(command, answer) => command.run(answer)}
          onClose={() => setOpen(undefined)}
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
        onChange={change}
        onCommands={() => setOpen('commands')}
      />
      <Help Entries={HelpEntries} />
      <Options standsUnder={THIS_SONG} />
    </div>
  )
}
