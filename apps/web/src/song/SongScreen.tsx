import type { ImportReport } from '@gakufu/core'
import {
  chordNames,
  withFields,
  type Song,
  type StrumPattern,
  type Told,
} from '@gakufu/song'
import { playPattern } from '@gakufu/song/play'
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { saveNow, useUnsaved } from '../autosave.ts'
import { keepAwake } from '../awake.ts'
import { CommandList } from '../CommandList.tsx'
import type { Named } from '../db.ts'
import { HelpEntries } from '../Help.tsx'
import { found } from '../finding.ts'
import { Help } from '../HelpPopover.tsx'
import { LineBox } from '../LineBox.tsx'
import { LinkedBar } from '../LinkedBar.tsx'
import { setFullScreen, useFullScreen } from '../fullScreen.ts'
import { goBackTo } from '../goingBack.ts'
import {
  ListBar,
  openNeighbour,
  turnToNeighbour,
  wayBack,
  type ReadIn,
} from '../ListBar.tsx'
import { OPTIONS } from '../Options.tsx'
import { isHandheld, pressedBy, usePointer } from '../pointer.ts'
import { takePrintRequest, usePrint } from '../print.ts'
import { useScoreDress, useSettings } from '../settings.ts'
import { SharedNote } from '../SharedNote.tsx'
import type { SharedAs } from '../sharing.ts'
import { useSwipe } from '../swiping.ts'
import { duplicateSong } from './changeSongs.ts'
import {
  CHORD_POPOVER,
  ChordPopover,
  nameHeld,
  type ChordHeld,
} from './ChordPopover.tsx'
import { shapeOf } from './chordShapes.ts'
import {
  makeRiffScore,
  makeSheetMusic,
  riffsOf,
  type RiffPlace,
} from './conversions.ts'
import {
  canUndo,
  changed,
  playedOtherwise,
  redone,
  typed,
  undone,
  withTextClosed,
  withTextOpen,
  type SongEditing,
} from './editing.ts'
import { GoingRow } from './GoingRow.tsx'
import type { OpenSong } from './openSong.ts'
import type { SongAction } from './songActions.ts'
import { saveChordPro, saveSongCopy, shareSong } from './songFiles.ts'
import { readSongLine, TRANSPOSE, type Changed } from './songLine.ts'
import { SongBar } from './SongBar.tsx'
import { songCommands, type SongCommand } from './songCommands.ts'
import { SongSheet } from './SongSheet.tsx'
import { SongText } from './SongText.tsx'
import { SongTools, transposedBy } from './SongTools.tsx'
import { useStaying } from './staying.ts'
import { hearSound, hush, playChord, playPatternOn } from './sounding.ts'
import { ThisSong } from './ThisSong.tsx'
import { ToldBar } from './ToldBar.tsx'
import { useGoer, useTimbre } from './useGoer.ts'
import { useFingerTaps } from '../fingerTaps.ts'
import { turnSheet, useSteadyPlace } from './useSheet.ts'
import { useSongKeys } from './useSongKeys.ts'
import { sizeWithFingers } from './wordSize.ts'

const KEEP_FIRST = 'Viewing. Keep the song to edit.'
const UNREAD = 'The text can’t be read yet. Mend it or close it first.'

function showPopover(id: string): void {
  document.getElementById(id)?.showPopover()
}

// A song, open to be played from: its sheet with what is used most over it, and
// the bars away once they are not wanted.
export function SongScreen(props: {
  open: OpenSong
  // Given for a song from a link that is not in the library.
  linked: { alreadyThere: Named | undefined } | undefined
  // Given for a song read in a list: the list, and where the song is in it.
  list: ReadIn | undefined
  // What the reading of the sheet it was just made of left out or guessed.
  told: Told[]
  onToldClosed: () => void
  // A score was made of the song, with a report of what it has not.
  onImported: (id: string, report: ImportReport) => void
}) {
  const { open, linked, list } = props
  const editing = useSyncExternalStore(open.onChange, open.now)
  const { song, text } = editing
  const isLinked = linked !== undefined
  // Whether some of the text is not in the song, which closing it would lose.
  const isUnread = text?.problem !== undefined
  const [held, setHeld] = useState<ChordHeld>()
  const back = wayBack(list)
  const isFull = useFullScreen()
  // Whether it is asked if the text is closed all the same.
  const [asksToClose, setAsksToClose] = useState(false)
  const [typing, setTyping] = useState<'commands' | 'line'>()
  // What was last said, until the next thing is done.
  const [notice, setNotice] = useState<string>()
  // What came of the last “Share a link”, until something else is done.
  const [sharedAs, setSharedAs] = useState<SharedAs>()
  // What the last change could not take along, or the last file, until it is
  // closed. The same is said of a change once.
  const [left, setLeft] = useState<{ about: string; told: Told[] }>()
  const [saidOnce, setSaidOnce] = useState<string[]>([])
  const sheet = useRef<HTMLDivElement>(null)
  const { songSize, songShapes, songColumns } = useSettings()
  const dress = useScoreDress()
  const isByTouch = usePointer() === 'touch'
  // In a list, and on a phone or a tablet, the words are as large as for reading
  // all the time, so that the bars come and go with no word moved. They then go
  // by themselves as the song is read on.
  const [isSteady] = useState(() => list !== undefined || isHandheld())
  const isUnsaved = useUnsaved()
  const print = usePrint(setNotice)
  useSteadyPlace(sheet, isLinked ? undefined : song.id)
  const timbre = useTimbre()
  const { goer, going } = useGoer(
    sheet,
    { song, timbre, isTextOpen: text !== undefined },
    say,
  )

  useEffect(() => {
    document.title = `${song.title} · Gakufu`
  }, [song.title])
  useEffect(() => keepAwake(), [])
  useEffect(() => hush, [])
  useEffect(
    () => (sheet.current ? sizeWithFingers(sheet.current) : undefined),
    [],
  )
  // A pressed chord is known by its place, which may be another chord's once
  // the song has changed, as by another device.
  useEffect(() => {
    document.getElementById(CHORD_POPOVER)?.hidePopover()
  }, [song])
  useStaying(isUnread, () => setAsksToClose(true))
  // A song opened by the library's “Export PDF” is printed at once.
  useEffect(() => {
    if (takePrintRequest(song.id)) print()
  }, [song.id, print])

  // What is said while the bars are away brings them back, for it is said there.
  function say(what: string | undefined) {
    setNotice(what)
    if (what) setFullScreen(false)
  }

  // The bars go as the song is read on: its page is turned, or it goes by itself.
  function readOn() {
    if (isSteady && !text) setFullScreen(true)
  }
  const isGoing = going.does !== 'nothing'
  const goOn = useEffectEvent(readOn)
  useEffect(() => {
    if (isGoing) goOn()
  }, [isGoing])

  function edit(how: (editing: SongEditing) => SongEditing): boolean {
    // The change would write the text anew, without what is not in the song.
    if (isUnread) {
      setNotice(UNREAD)
      return false
    }
    return put(how)
  }

  function put(how: (editing: SongEditing) => SongEditing): boolean {
    setSharedAs(undefined)
    const refusal = open.change(how)
    setNotice(refusal)
    return refusal === undefined
  }

  // Changes the song, and gives back whether it could.
  function change(how: (song: Song) => Changed): boolean {
    // What it leaves is said of the song as it is before the change.
    const { told } = how(song)
    if (!edit((now) => changed(now, (song) => how(song).song))) return false
    const fresh = told.filter(({ what }) => !saidOnce.includes(what))
    if (fresh.length === 0) return true
    setSaidOnce([...saidOnce, ...fresh.map(({ what }) => what)])
    setLeft({ about: 'left alone.', told: fresh })
    return true
  }

  function undo() {
    if (canUndo(editing)) edit(undone)
    else setNotice('Nothing to undo.')
  }

  function redo() {
    if (editing.future.length > 0) edit(redone)
    else setNotice('Nothing to redo.')
  }

  // Two fingers tapped on the song undo and three redo, and say so, since a
  // song's changes have no names.
  useFingerTaps('.song', {
    onUndo() {
      const isUndone = canUndo(editing)
      undo()
      if (isUndone) setNotice('Undone.')
    },
    onRedo() {
      const isRedone = editing.future.length > 0
      redo()
      if (isRedone) setNotice('Redone.')
    },
  })

  function toggleText() {
    setFullScreen(false)
    if (isLinked) setNotice(KEEP_FIRST)
    else if (text) closeText()
    else edit(withTextOpen)
  }

  function closeText() {
    if (isUnread) setAsksToClose(true)
    else edit(withTextClosed)
  }

  // How long the song takes is no change that Undo steps through. It gives back
  // whether it could be set.
  function setDuration(duration: number | undefined): boolean {
    const refusal = open.change((now) =>
      playedOtherwise(now, (song) => withFields(song, { duration })),
    )
    setNotice(refusal)
    return refusal === undefined
  }

  // Plays one chord, in place of the whole song.
  function play(name: string) {
    goer.stop()
    const shown = shapeOf(song, name, timbre.on)
    if (shown) void playChord(shown, timbre.sound, setNotice)
  }

  // Plays a strum pattern on the first chord of the song.
  function strum(
    pattern: StrumPattern,
    onStep: (step: number | undefined) => void,
  ) {
    goer.stop()
    const [first] = chordNames(song)
    void playPatternOn(
      playPattern(song, pattern),
      timbre,
      first === undefined ? undefined : shapeOf(song, first, timbre.on),
      setNotice,
      onStep,
    )
  }

  function hold(chord: ChordHeld, button: HTMLButtonElement) {
    setHeld(chord)
    // The popover stands under the button that has the keyboard.
    button.focus({ preventScroll: true })
    showPopover(CHORD_POPOVER)
    const name = nameHeld(song, chord)
    if (name !== undefined) play(name)
  }

  // Opens what is after this song in its list, or before it. With none, it says
  // so.
  function goToNeighbour(direction: 1 | -1, open = openNeighbour) {
    if (open(list, direction)) return
    const end = direction === 1 ? 'The last of the list.' : 'The first of it.'
    say(list ? end : 'Not read in a list.')
  }

  // While a list is read, the page after a song's last is the next one's first,
  // and the page before its first the last of the one before.
  // A song that is being typed is not left by a turn.
  function turn(direction: 1 | -1) {
    const hasTurned = sheet.current && turnSheet(sheet.current, direction)
    const isLeft = !hasTurned && list && !text
    if (hasTurned || isLeft) readOn()
    if (isLeft) goToNeighbour(direction, turnToNeighbour)
  }

  // Gives the song away as it is now. What came of it is said over the sheet,
  // where the panel would cover it.
  function give({ does }: SongAction) {
    document.getElementById(OPTIONS)?.hidePopover()
    setNotice(undefined)
    setSharedAs(undefined)
    if (does === 'print') print()
    else if (does === 'saveCopy') saveSongCopy(song)
    else if (does === 'makeScore') void makeScore(() => makeSheetMusic(song))
    else if (does === 'shareLink') void shareSong(song).then(setSharedAs)
    else {
      const told = saveChordPro(song)
      setLeft(
        told.length > 0
          ? { about: 'exported in another way.', told }
          : undefined,
      )
    }
  }

  // Makes a score of the song or of some of it, and opens that.
  async function makeScore(make: () => ReturnType<typeof makeSheetMusic>) {
    try {
      const { id, report } = await make()
      props.onImported(id, report)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const riffs = useMemo(() => riffsOf(song), [song])
  const takeRiff = (riff: RiffPlace) =>
    void makeScore(() => makeRiffScore(song, riff))

  async function duplicate() {
    try {
      const id = await duplicateSong(song)
      location.hash = `#/score/${encodeURIComponent(id)}`
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const toggleFullScreen = () => setFullScreen(!isFull)
  const on = {
    undo,
    redo,
    toggleText,
    toggleFullScreen,
    openNeighbour: (direction: 1 | -1) => goToNeighbour(direction),
    togglePlaying: goer.togglePlaying,
    toggleScrolling: goer.toggleScrolling,
    openLine() {
      // The line stands with the bars.
      setFullScreen(false)
      setTyping('line')
    },
    openHelp: () => showPopover('help'),
  }
  const commands = songCommands({
    ...on,
    song,
    does: going.does,
    isLinked,
    songSize,
    change,
    refuse: setNotice,
    give,
    riffs,
    takeRiff,
    duplicate: () => void duplicate(),
    showOptions: () => showPopover(OPTIONS),
  })
  useSongKeys({
    ...on,
    turn,
    leave() {
      if (text) closeText()
      else if (isFull) setFullScreen(false)
      else if (back) goBackTo(back.to)
    },
    saveCopy: () => saveSongCopy(song),
    print,
    openCommands: () => setTyping('commands'),
  })

  // A tap on either side turns the page, and one in the middle takes the bars
  // away or brings them back. With the mouse, on a song that is read in no list,
  // it may be for selecting words while they are there.
  function onTap(event: React.MouseEvent) {
    const { target, currentTarget, clientX } = event
    const isOnControl =
      target instanceof Element &&
      target.closest('button, a, summary, form, .bar, .report') !== null
    if (isOnControl || getSelection()?.isCollapsed === false) return
    setNotice(undefined)
    if (!isFull && !list && pressedBy() !== 'touch') return
    const { left: edge, width } = currentTarget.getBoundingClientRect()
    const third = Math.floor(((clientX - edge) / width) * 3)
    if (third === 1) toggleFullScreen()
    else turn(third < 1 ? -1 : 1)
  }
  const swipe = useSwipe((direction) => {
    if (list) goToNeighbour(direction)
  })

  const size: CSSProperties & Record<'--size', string> = { '--size': songSize }
  const tools = (
    <SongTools
      semitones={transposedBy(song)}
      does={going.does}
      isWaiting={going.isWaiting}
      onPlay={goer.togglePlaying}
      onScroll={goer.toggleScrolling}
      onTranspose={(semitones) => {
        const { change: move } = TRANSPOSE.read(String(semitones), song)
        if (move) change(move)
      }}
    />
  )
  return (
    <div
      className="editor"
      data-help="song"
      data-full-screen={isFull || undefined}
    >
      <SongBar
        title={song.title}
        artist={song.artist}
        back={back}
        canUndo={canUndo(editing)}
        canRedo={editing.future.length > 0}
        hasText={!isLinked}
        isTextOpen={text !== undefined}
        onUndo={undo}
        onRedo={redo}
        onText={toggleText}
        isFull={isFull}
        onFull={toggleFullScreen}
      />
      <div className="song-work">
        <div
          className="song"
          ref={sheet}
          data-large={isFull || isSteady || undefined}
          data-steady={isSteady || undefined}
          data-columns={songColumns}
          style={size}
          onClick={onTap}
          {...((isFull || isSteady) && swipe)}
        >
          <div className="song-head">
            {linked && (
              <LinkedBar
                {...linked}
                id={song.id}
                onKeep={() => ({ song: open.now().song })}
              />
            )}
            {!isByTouch && tools}
          </div>
          <div className="page" {...dress}>
            <SongSheet
              song={song}
              shapes={songShapes}
              held={held}
              onHold={hold}
              onPlay={play}
              onPlayPattern={strum}
            />
          </div>
          <div className="song-foot">
            {isGoing && (
              <GoingRow
                going={going}
                song={song}
                isFull={isFull}
                onStop={goer.stop}
                onSpeed={goer.setSpeed}
                onDuration={setDuration}
              />
            )}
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
            {left && <ToldBar {...left} onClose={() => setLeft(undefined)} />}
            {sharedAs && (
              <SharedNote
                shared={sharedAs}
                onSaveCopy={() => saveSongCopy(song)}
                onClose={() => setSharedAs(undefined)}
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
            asksToClose={isUnread && asksToClose}
            onType={(words) => {
              setAsksToClose(false)
              put((now) => typed(now, words))
            }}
            onClose={closeText}
            onCloseAnyway={() => {
              setAsksToClose(false)
              put(withTextClosed)
            }}
          />
        )}
      </div>
      {list && !text && <ListBar title={song.title} list={list} />}
      {typing === 'commands' && (
        <CommandList<SongCommand>
          name="Commands"
          search="Search commands"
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
          onClose={() => setTyping(undefined)}
        />
      )}
      <ChordPopover
        song={song}
        shapes={songShapes}
        held={held}
        onPlay={play}
        onChange={
          isLinked
            ? undefined
            : (how) => change((song) => ({ song: how(song), told: [] }))
        }
        onClose={() => setHeld(undefined)}
      />
      <ThisSong
        song={song}
        isLinked={isLinked}
        goer={goer}
        going={going}
        notice={notice}
        onChange={change}
        onDo={give}
        riffs={riffs}
        onRiff={takeRiff}
        onDuplicate={() => void duplicate()}
        onDuration={setDuration}
        onHear={(sound) => {
          goer.stop()
          void hearSound(sound, timbre, setNotice)
        }}
        onNotice={setNotice}
        onCommands={() => setTyping('commands')}
      />
      <Help Entries={HelpEntries} />
    </div>
  )
}
