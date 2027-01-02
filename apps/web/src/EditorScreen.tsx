import {
  measureNumbers,
  setInstrument,
  type ImportReport,
  type Instrument,
  type Score,
} from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { appKeyOf, useAppKey } from './appKeys.ts'
import { KEEP_TO_SAVE, SAVED, saveNow, useUnsaved } from './autosave.ts'
import { keepAwake } from './awake.ts'
import type { Held } from './circle/circles.ts'
import { CircleTools } from './circle/CircleTools.tsx'
import { heldAtUsualPlace } from './circle/holding.ts'
import { saidOver } from './circle/saidOver.ts'
import { NOTHING } from './clearOfWork.ts'
import { CompareBar } from './CompareBar.tsx'
import { ComparePane } from './ComparePane.tsx'
import { endComparing, offerComparing } from './comparing.ts'
import { useTried } from './features.ts'
import { FindLine } from './FindLine.tsx'
import { HelpEntries } from './Help.tsx'
import { Help } from './HelpPopover.tsx'
import { setFullScreen, useFullScreen } from './fullScreen.ts'
import { useSaysGaveWay } from './givingWay.ts'
import { goBackTo } from './goingBack.ts'
import { EditBar, TopBar } from './Bars.tsx'
import type { KeptReport, Named } from './db.ts'
import { arrange, type Side } from './desk.ts'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import { OPTIONS, showOptions } from './Options.tsx'
import { useScoreDress, useSettings } from './settings.ts'
import type { Command, Shell } from './command.ts'
import {
  commandById,
  commandFor,
  isOffered,
  keysOf,
  refuseUnoffered,
  whereOf,
} from './lookup.ts'
import { goToIssue } from './issueActions.ts'
import {
  byApp,
  type Editor,
  KEEP_FIRST,
  named,
  NORMAL,
  partAtSelection,
  refuse,
  say,
} from './editor.ts'
import { Fingering } from './Fingering.tsx'
import { ImportedChanges } from './ImportedChanges.tsx'
import { SOUNDFONT_FILE } from './ImportedSounds.tsx'
import { jumpNotice } from './jumps.ts'
import { keepingTyped } from './keepingTyped.ts'
import { Keyboard } from './Keyboard.tsx'
import { keyInWords } from './keyNames.ts'
import { isShortcutElsewhere, unboundNotice, unboundOffer } from './keys.ts'
import { isCovered, staysOver } from './leaving.ts'
import { LookUp, LOOK_UP } from './LookUp.tsx'
import { loadSongs } from './lazy.ts'
import { LinkedBar } from './LinkedBar.tsx'
import {
  isOnlyRead,
  openNeighbour,
  turnToNeighbour,
  wayBack,
  type ReadIn,
} from './ListSteps.tsx'
import {
  endTyping,
  isReading,
  isTyping,
  setEditing,
  setReading,
  touch,
} from './modes.ts'
import { duplicate } from './newScores.ts'
import { Palette } from './Palette.tsx'
import { Pasting } from './Pasting.tsx'
import { Repeating } from './Repeating.tsx'
import { ScoreBar } from './ScoreBar.tsx'
import { PartAsScore, usePartAsScore } from './PartAsScore.tsx'
import { changeInstrument } from './partChanges.ts'
import {
  fetchSound,
  isPlaying,
  stopPlayback,
  togglePlayback,
  toggleRepeating,
  usePlaying,
  useWaiting,
} from './playback.ts'
import { changeInSight } from './placeInSight.ts'
import { PictureMenu } from './PictureMenu.tsx'
import { strike } from './piano/hand.ts'
import { PianoWindow } from './piano/PianoWindow.tsx'
import { LETTERS, typedMidi } from './piano/typedKeys.ts'
import { PlayIn } from './PlayIn.tsx'
import { topMeasure, turnPage } from './reading.ts'
import { backFromTake, dropPlayIn, leavePlayIn, stopPlayIn } from './playIn.ts'
import { isBusy, isTaking } from './playInState.ts'
import { takePrintRequest, usePrint } from './print.ts'
import { SharedNote } from './SharedNote.tsx'
import { prepareToShare, shareLink, type SharedAs } from './sharing.ts'
import { ScoreSurface } from './ScoreSurface.tsx'
import {
  detachSource,
  showSource,
  showSourceBeside,
  toggleSourceShown,
  useSource,
} from './source.ts'
import { SourcePane } from './SourcePane.tsx'
import { Saying, StatusLine } from './StatusLine.tsx'
import { ThisScore } from './ThisScore.tsx'
import { askBox } from './textBox.ts'
import { hearSelected } from './trying.ts'
import { IssuesPanel } from './Issues.tsx'
import { issuesOf, type Issue } from './issues.ts'
import { VerseText } from './VerseText.tsx'
import {
  dropVerseText,
  keepVerseText,
  openText,
  shownScore,
} from './verseText.ts'
import { tabOf } from './tabs.ts'
import { TransposePanel } from './Transpose.tsx'
import { goToMeasure } from './selection.ts'
import { isOfSound } from './soundNotices.ts'
import { getEditor, setEditor, update, useEditor } from './store.ts'
import { isInTools } from './tools/address.ts'
import { useToolWindows } from './toolWindows.ts'
import { isUnkept } from './unkept.ts'
import { useHasKeyboard, usePointer } from './pointer.ts'
import { bothCovered, type Covered } from './windowBox.ts'
import { opensClear, useSideWidth } from './usualSizes.ts'
import { tellRowHeight } from './rowHeight.ts'
import { isPhoneSized } from './screenSizes.ts'
import { useStandsAt } from './windowPlace.ts'
import { useUndoTaps } from './useUndoTaps.ts'
import { useWindowSize } from './useWindowSize.ts'

// The score and what was last said of its jumps, so the same is said once and
// not at every playing.
let saidOfJumps: string | undefined

// Says, where playing has started, that the score's jumps cannot be followed
// and it is played straight through.
function sayJumpNotice(): void {
  const { score } = getEditor()
  // A jump that was passed as right to leave as written is not spoken of.
  const isJumpAnIssue = issuesOf(score).some(({ kind }) => kind === 'jump')
  const notice = isJumpAnIssue ? jumpNotice(score) : undefined
  if (!notice || saidOfJumps === `${score.id} ${notice}`) return
  saidOfJumps = `${score.id} ${notice}`
  update((editor) => refuse(editor, notice))
}

// Keeps the lyric or chord symbol being typed, or the words of an open text,
// for a command that does something with the score and changes nothing in it.
// The box stays, with the keyboard.
function keepTyped(): void {
  askBox('save')
  if (openText(getEditor())) update(keepVerseText)
}

// Goes to an issue that was pressed, in the score and on the original pages
// where it has them. While viewing, Change is then a tap away.
function goTo(issue: Issue): void {
  keepingTyped((editor) => touch(goToIssue(editor, issue), NORMAL))
  showSource()
}

// Does what a button of the list of issues says. While viewing nothing else
// changes the score: this turns editing on as well, which has Undo at the top.
function fix(change: (editor: Editor) => Editor): void {
  keepingTyped((editor) => change(setEditing(touch(editor, NORMAL), true)))
}

function openStored(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

// Does what may fail with the open score, and says why when it does.
async function orSayWhy(work: (score: Score) => Promise<void>): Promise<void> {
  try {
    await work(getEditor().score)
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    update((editor) => refuse(editor, why))
  }
}

// Opens a second score that is all the open one is.
async function openDuplicate(score: Score): Promise<void> {
  openStored(await duplicate(score))
}

// Makes another score of the open one, unless that is from a link and not
// kept: it is kept first, as before any change.
function ifKept(make: () => void): void {
  if (isUnkept()) update((editor) => refuse(editor, KEEP_FIRST))
  else make()
}

// Whether a key press belongs to the control that has the focus: text
// in a field, a choice in a menu, or Space and Enter on a button or link.
function belongsToControl(event: KeyboardEvent): boolean {
  const { target, key } = event
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return true
  }
  const presses = key === ' ' || key === 'Enter'
  return (
    presses &&
    target instanceof Element &&
    target.closest('button, a, summary') !== null
  )
}

function isPlainKey(event: KeyboardEvent): boolean {
  return !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
}

function sayRefused(why: string): void {
  update((editor) => refuse(editor, why))
}

export function EditorScreen(props: {
  // Given for a score from a link that is not in the library.
  linked: { alreadyThere: Named | undefined } | undefined
  // Given for a score read in a list: the list, and where the score is in it.
  list: ReadIn | undefined
  report: ImportReport | undefined
  // What was kept of the import with the score.
  keptReport: KeptReport | undefined
  onReportClosed: () => void
  // A song was made of the score, which says what it has not.
  onSongRead: (id: string, told: Told[]) => void
}) {
  const id = useEditor((editor) => editor.score.id)
  const title = useEditor((editor) => editor.score.title)
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  const mode = useEditor((editor) => editor.mode.name)
  const reading = useEditor(isReading)
  const typing = useEditor(isTyping)
  const isByTouch = usePointer() === 'touch'
  // What is picked on the page while the score is viewed, by the mode that
  // changes it.
  const isPicked = useEditor(
    (editor) =>
      editor.mode.name === 'view' && editor.mode.touched !== undefined,
  )
  // A score read in a list is read whenever it is not worked on, with the bars
  // there or away. Any other is viewed while they are there.
  const isToRead = isOnlyRead(props.list, isByTouch)
  const isFullScreen = useFullScreen()
  const isFull = isFullScreen && reading
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const hasGuitar = useEditor((editor) =>
    editor.score.parts.some((part) => part.instrument === 'guitar'),
  )
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const [finding, setFinding] = useState(false)
  const playing = usePlaying()
  const waiting = useWaiting()
  const isGoing = playing || waiting
  const source = useSource()
  // What is beside the score. The fingering starts open on a guitar score,
  // where it shows the neck, but only where it takes nothing from the music,
  // and not where that is to be read.
  const [hasFingering, setHasFingering] = useState(
    () => hasGuitar && !isToRead && !source?.shown && opensClear(),
  )
  const [hasIssues, setHasIssues] = useState(false)
  const screen = useWindowSize()
  // The piano when it is asked for, in any mode. A finger has it besides
  // whenever notes are written, but where the guitar's neck, which writes them
  // too, is open.
  const [hasPiano, setHasPiano] = useState(false)
  // A phone has room for one of the three.
  const isPhone = isPhoneSized(screen.width, screen.height)
  function show(one: 'fingering' | 'issues' | 'piano', isShown: boolean) {
    const change = {
      fingering: setHasFingering,
      issues: setHasIssues,
      piano: setHasPiano,
    }
    if (isPhone) for (const close of Object.values(change)) close(false)
    change[one](isShown)
  }
  const settings = useSettings()
  const hasKeyboard = useHasKeyboard()
  // A score that has its original pages can be compared with them.
  const canCompare = useTried('compareMeasures') && source !== undefined
  useEffect(() => {
    setEditor(offerComparing(getEditor(), canCompare))
  }, [id, canCompare])
  const isComparing = useEditor((editor) => editor.comparing === 'on')
  const showsPages = (source?.shown === true || isComparing) && !isFull
  // A phone has no room for the list beside a page that is compared, which tells
  // of the issues of its measure.
  const isIssuesOn = hasIssues && !(isPhone && isComparing)
  const showsIssues = isIssuesOn && !isFull
  const isFingeringOn = hasFingering && !(isPhone && isIssuesOn)
  const showsFingering = isFingeringOn && !isFull
  // What is held has the circle of choices open by touch, and what a right click
  // is on its menu.
  const [held, setHeld] = useState<Held>()
  const staysForFinger =
    isByTouch && mode === 'notes' && !(hasFingering && instrument === 'guitar')
  const showsPiano = (hasPiano || staysForFinger) && !isFull && !isTextOpen
  // What a finger writes with the keyboard, in the place of the score's bar.
  const writingTab = useEditor((editor) => tabOf(editor.mode))
  const tab = isByTouch ? writingTab : undefined
  // The keys leave a phone room for the music, and for no more.
  const isShortOfRoom = isPhone && tab === 'notes'
  const isCarrying = useEditor(({ carried }) => carried !== undefined)
  const isPasting = isByTouch && isCarrying
  const isRepeating =
    useEditor(({ passage }) => passage !== undefined) && playing
  const scoreDress = useScoreDress()
  const issueCount = useEditor((editor) => issuesOf(editor.score).length)
  // The import report is a way in to the list until the list is open.
  const isWayIn = !isIssuesOn && issueCount > 0
  const hasReport =
    !isShortOfRoom && (isWayIn || (props.report?.items.length ?? 0) > 0)
  const unsaved = useUnsaved()
  const print = usePrint(sayRefused)
  useUndoTaps(run)
  // What came of the last “Share a link”, until something else is done.
  const [sharedAs, setSharedAs] = useState<SharedAs>()
  const partAsScore = usePartAsScore()
  const askForPart = (instrument?: Instrument) => {
    const part = partAtSelection(getEditor())
    void orSayWhy((score) =>
      partAsScore.ask({ score, part, ...(instrument && { instrument }) }),
    )
  }

  useEffect(() => {
    document.title = `${title} · Gakufu`
  }, [title])

  // The screen stays on while a score is read, and through a list, where
  // the bars are back only to go on to something.
  const staysAwake = reading || (props.list !== undefined && mode === 'view')
  useEffect(() => (staysAwake ? keepAwake() : undefined), [staysAwake])

  function hideBars() {
    update((editor) => setReading(editor, true))
    setFullScreen(isReading(getEditor()))
  }
  function showBars() {
    setFullScreen(false)
    if (!isToRead) update((editor) => setReading(editor, false))
  }
  // Editing brings the bars back, and a finger that comes to a score that a mouse
  // was reading has on it what it has on any other.
  useEffect(() => {
    if (!reading) setFullScreen(false)
    else if (isByTouch && !isFullScreen) {
      update((editor) => setReading(editor, false))
    }
  }, [reading, isByTouch, isFullScreen])

  // What is open beside the score or under it was asked for, and would go with
  // the bars.
  const isAccompanied =
    showsPages || showsIssues || showsFingering || showsPiano
  // The bars go as a score is read on: its page is turned, or it plays.
  function readOn() {
    if (isReading(getEditor()) && !isAccompanied) setFullScreen(true)
  }
  const playOn = useEffectEvent(readOn)
  useEffect(() => {
    if (isGoing) playOn()
  }, [isGoing])

  // Opens the score after this one in its list, or the one before. With none,
  // it says so, with the bars there to go on from.
  function goToNeighbour(direction: 1 | -1, open = openNeighbour) {
    const { list } = props
    if (open(list, direction)) return
    showBars()
    const end = direction === 1 ? 'The last of the list.' : 'The first of it.'
    update((editor) => refuse(editor, list ? end : 'Not read in a list.'))
  }

  // Why there is no sound is said with the bars.
  const isSilent = useEditor(({ notice }) => notice && isOfSound(notice))
  const sayWhy = useEffectEvent(() => {
    if (isFull) showBars()
  })
  useEffect(() => {
    if (isSilent) sayWhy()
  }, [isSilent])

  // Where the page stood as the score last stopped.
  const restedAt = useRef<number>(undefined)
  const wasPlaying = useRef(false)
  useEffect(() => {
    if (wasPlaying.current && !playing) restedAt.current = topMeasure()
    wasPlaying.current = playing
  }, [playing])
  // A score that is read plays from the line the reader has turned to, where
  // nothing on it is picked.
  function selectWhatIsRead() {
    const at = topMeasure()
    const isRead = reading || (isByTouch && mode === 'view' && !isPicked)
    if (!isRead || isGoing || at === restedAt.current) return
    update((editor) => byApp(goToMeasure(editor, at ?? 0)))
  }

  // A score opened by the library's "Export PDF" is printed at once.
  useEffect(() => {
    if (takePrintRequest(id)) print()
  }, [id, print])

  const shell: Shell = {
    togglePlayback: () => {
      selectWhatIsRead()
      togglePlayback()
      if (isPlaying()) sayJumpNotice()
    },
    playFromHere: () => {
      stopPlayback()
      shell.togglePlayback()
    },
    toggleRepeating,
    fetchSound: (sound) => void fetchSound(sound),
    importSound: () => {
      // Its sounds are listed there.
      const options = document.getElementById(OPTIONS)
      if (!options?.matches(':popover-open')) options?.showPopover()
      options?.querySelector('.sounds')?.setAttribute('open', '')
      document.getElementById(SOUNDFONT_FILE)?.click()
    },
    openFind: () => {
      prepareToShare()
      setFinding(true)
    },
    toggleSidePanel: () => show('fingering', !isFingeringOn),
    toggleIssues: () => {
      if (!isIssuesOn && issueCount > 0) showSourceBeside()
      if (isPhone) update(endComparing)
      show('issues', !isIssuesOn)
    },
    // A finger writes notes with the piano alone, so closing it is “Done”.
    togglePiano: () => {
      if (staysForFinger) run(commandById('view'))
      show('piano', !hasPiano && !staysForFinger)
    },
    showPiano: () => show('piano', true),
    hearSelected,
    openLookUp: () => document.getElementById(LOOK_UP)?.showPopover(),
    openOptions: showOptions,
    openPlayIn: () => document.getElementById('play-in')?.showPopover(),
    print,
    toggleSource: toggleSourceShown,
    showSource,
    detachSource: () => void detachSource(),
    exportMusicXml: () => void orSayWhy(saveMusicXml),
    exportMidi: () => void orSayWhy(saveMidi),
    shareLink: () => {
      // What came of it is said over the score, where the panel would cover it.
      document.getElementById(OPTIONS)?.hidePopover()
      void shareLink(getEditor().score).then(setSharedAs)
    },
    saveCopy: () => saveCopy(getEditor().score),
    changeInstrument: (instrument) => {
      const editor = getEditor()
      if (setInstrument(editor.score, partAtSelection(editor), instrument)) {
        keepingTyped((now) => changeInstrument(now, instrument))
      } else askForPart(instrument)
    },
    takePart: () => ifKept(askForPart),
    duplicate: () => ifKept(() => void orSayWhy(openDuplicate)),
    makeSong: () =>
      ifKept(
        () =>
          void orSayWhy(async (score) => {
            const songs = await loadSongs()
            const { id, told } = await songs.makeSong(score)
            props.onSongRead(id, told)
          }),
      ),
    closeScore: () => {
      goBackTo(wayBack(props.list)?.to ?? '#/')
    },
    turnPage: (direction) => {
      // While a list is read, the page after a score's last is the next
      // score's first, and the page before its first the last of the score
      // before. A score that is being edited is not left by a turn.
      const hasTurned = turnPage(direction)
      const isLeft = !hasTurned && props.list && mode === 'view'
      if (hasTurned || isLeft) readOn()
      if (isLeft) goToNeighbour(direction, turnToNeighbour)
    },
    openNeighbour: (direction) => goToNeighbour(direction),
    toggleFullScreen: () => (isFull ? showBars() : hideBars()),
    stepOut: () => (isFull ? showBars() : shell.closeScore()),
    openHelp: () => document.getElementById('help')?.showPopover(),
  }

  // A finger begins to change something with nothing playing: what is heard would
  // move on from it.
  const isChanging = isByTouch && mode !== 'view'
  useEffect(() => {
    if (isChanging) stopPlayback()
  }, [isChanging, tab])

  // The letters are the keys of a piano that is shown.
  useEffect(() => {
    if (!showsPiano) update((editor) => endTyping(editor))
  }, [showsPiano])

  // The score falls silent where the tools are opened over it, and hears no more
  // of what is played, which is for them.
  useEffect(() => {
    const onHash = () => {
      if (!isInTools(location.hash)) return backFromTake()
      stopPlayback()
      leavePlayIn()
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // A take or step entry ends with the score it is played into.
  useEffect(() => dropPlayIn, [])

  // Where a key or a command is run: where the editor is, and how Options
  // has one note of a chord reached, the arrow keys read, and Ctrl+R used.
  const whereNow = () => ({
    ...whereOf(getEditor()),
    chordKeys: settings.chordKeys,
    redoKey: settings.redoKey,
    arrows: settings.arrows,
  })
  function run(command: Command, answer = '') {
    // Going to another mode is not yet doing something else, and the music
    // would move as the bar over it goes.
    if (command.kind !== 'modes') setSharedAs(undefined)
    // The score is the take's until it ends, which `update` says.
    if (isTaking()) {
      update((editor) => editor)
      return
    }
    // A command the mode doesn't offer says why it did nothing.
    if (!isOffered(command, whereNow())) {
      update((editor) => refuseUnoffered(command, editor))
      return
    }
    const { edit, act } = command
    // What a lyric or chord box does at a key is done by the box, which
    // has the text: with no box open there is nothing to run.
    if (!edit && !act) {
      if (command.box && askBox(command.box)) return
      const keys = keysOf(command).map(keyInWords).join(' or ')
      const notice = `“${command.title}” is a key of the text box: ${keys}.`
      update((editor) => refuse(editor, notice))
      return
    }
    if (edit) {
      // A change is called what its command is, for an undo of it to say so. A
      // step back or on keeps the names that are there.
      const isStep = command.id === 'undo' || command.id === 'redo'
      keepingTyped((editor) =>
        changeInSight(editor, (from) =>
          isStep
            ? edit(from, answer)
            : named(edit(from, answer), from, command.title),
        ),
      )
    } else {
      keepTyped()
      // What the key before was told is gone, as it is at a change.
      update((editor) => editor)
    }
    act?.(shell)
  }

  useSaysGaveWay((notice) => update((editor) => say(editor, notice)))

  useAppKey('find', () => run(commandById('find')))
  // The key that saves has nothing left to do but to say so: the score is
  // stored once more first, and what the browser refuses to store is said
  // over the score.
  useAppKey('save', () => {
    if (isUnkept()) update((editor) => refuse(editor, KEEP_TO_SAVE))
    else {
      void saveNow().then(
        () => update((editor) => say(editor, SAVED)),
        () => undefined,
      )
    }
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (appKeyOf(event)) return
      // Escape does one thing. It ends a take or step entry, or one that is
      // starting, wherever the keys are going, and does nothing while a take
      // is put right; or else what the control with the focus has it do; or
      // else it closes what stays open over the score.
      if (event.key === 'Escape') {
        if (isBusy()) return stopPlayIn()
        // The browser closes what covers the score, and only that.
        const isTaken = event.defaultPrevented || isCovered()
        const over = isTaken ? null : staysOver()
        if (over) return over.hidePopover()
      }
      // No key reaches the score behind something that covers it, wherever
      // the focus is. What stays open while the score is worked on leaves
      // it its keys.
      if (belongsToControl(event) || isCovered()) return
      // Escape stops what is playing before it goes back a step.
      if (event.key === 'Escape' && isPlaying()) {
        stopPlayback()
        return
      }
      // It leaves the verses' text as Cancel does, with the focus on one of
      // the text's buttons too.
      if (event.key === 'Escape' && openText(getEditor())) {
        update(dropVerseText)
        return
      }
      const where = whereNow()
      const played =
        isPlainKey(event) && where.isTyping && typedMidi(event.code)
      if (typeof played === 'number') {
        event.preventDefault()
        if (!event.repeat) {
          const press = { from: LETTERS, key: event.code }
          strike(press, played, event.timeStamp)
        }
        return
      }
      const command = commandFor(event, where)
      if (!command) {
        // A key that does nothing here says so.
        const notice = unboundNotice(event, where)
        const offer = unboundOffer(event, where)
        if (isShortcutElsewhere(event, where)) event.preventDefault()
        if (notice) update((editor) => refuse(editor, notice, offer))
        return
      }
      event.preventDefault()
      if (event.repeat && command.once) return
      run(command)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // Where each stands. A window that floats has no place in the desk.
  const fingeringAt = useStandsAt('fingering')
  const fingeringWidth = useSideWidth('fingering')
  const pianoAt = useStandsAt('piano')
  const deskWith = (stand: { fingering?: Side; piano?: Side }) => {
    const { fingering = fingeringAt, piano = pianoAt } = stand
    return arrange({
      ...screen,
      pages: showsPages,
      issues: showsIssues,
      comparing: isComparing,
      fingering:
        showsFingering && fingering !== 'float' ? fingering : undefined,
      fingeringWidth,
      piano: showsPiano && piano === 'bottom',
    })
  }
  const desk = deskWith({})
  // The row at the foot lies over the page, as the library's does over its list,
  // unless something else stands at an edge of the screen, which it would cover. The
  // marks are as high as the piano, and have room of their own as that has.
  const isRowOver = Object.keys(desk.at).length === 0 && tab !== 'marks'
  const room = useRef<HTMLDivElement>(null)
  const [underFingering, setUnderFingering] = useState(NOTHING)
  const [underPiano, setUnderPiano] = useState(NOTHING)
  const { covers: underTools } = useToolWindows()
  const covered = useMemo(
    () => bothCovered(bothCovered(underFingering, underPiano), underTools),
    [underFingering, underPiano, underTools],
  )
  const [lineCovers, setLineCovers] = useState<Covered>()

  function toggleFull() {
    if (mode !== 'view') run(commandById('view'))
    shell.toggleFullScreen()
  }

  return (
    <div
      className="editor"
      data-mode={mode}
      data-picked={isPicked || undefined}
      data-help={isByTouch ? 'touch' : mode}
      data-full-screen={isFull || undefined}
      data-typing={typing || undefined}
      data-issues={showsIssues || undefined}
    >
      <TopBar
        run={run}
        back={wayBack(props.list)}
        title={title}
        // A finger that changes the score has Undo and Redo there.
        list={mode === 'view' || !isByTouch ? props.list : undefined}
        playing={playing}
        reading={reading}
        isFull={isFull}
        onFull={toggleFull}
        sidePanel={isFingeringOn}
        piano={showsPiano}
        issues={isIssuesOn}
        finding={finding}
      />
      {!isByTouch && !reading && <EditBar run={run} />}
      {unsaved && (
        <div className="report" role="alert">
          <p className="problem">Not saved: the browser refused to store it.</p>
          <button onClick={() => saveCopy(shownScore(getEditor()))}>
            Save a copy
          </button>
        </div>
      )}
      {props.linked && (
        <LinkedBar
          {...props.linked}
          id={id}
          onKeep={() => ({ score: getEditor().score })}
        />
      )}
      {sharedAs && (
        <SharedNote
          shared={sharedAs}
          onSaveCopy={() => saveCopy(getEditor().score)}
          onClose={() => setSharedAs(undefined)}
        />
      )}
      {hasReport && props.report && (
        <ImportedChanges
          items={props.report.items}
          numbers={numbers}
          isWayIn={isWayIn}
          onOpen={shell.toggleIssues}
          onClose={props.onReportClosed}
        />
      )}
      <div
        className="work"
        data-turns={desk.takesTurns || undefined}
        style={{ gridTemplate: desk.template }}
      >
        {source && showsPages && !isComparing && (
          <SourcePane source={source} at={desk.at.pages} />
        )}
        {source && isComparing && (
          <ComparePane
            source={source}
            at={desk.at.pages}
            run={run}
            onFix={fix}
          />
        )}
        <div className="stage">
          <ScoreSurface
            run={run}
            onIssue={(issue) => {
              // While the score is compared, the page's pane tells of it.
              if (!isComparing) show('issues', true)
              goTo(issue)
            }}
            keepsPlace={props.linked === undefined}
            covered={lineCovers ?? covered}
            onHold={isByTouch ? setHeld : undefined}
            onRightClick={setHeld}
            onTurn={shell.turnPage}
            onFullScreen={shell.toggleFullScreen}
            onSwipe={(direction) => {
              if (props.list) goToNeighbour(direction)
            }}
          />
          <div className="window-room" ref={room} />
          {isByTouch && !tab && !isFull && (
            <div className="foot-margin" {...scoreDress} />
          )}
          <div className="at-foot" {...saidOver(held)}>
            {isPasting ? (
              <Pasting run={run} />
            ) : (
              (reading || (isByTouch && !hasKeyboard)) && <Saying run={run} />
            )}
            {isByTouch && isRepeating && <Repeating run={run} />}
          </div>
        </div>
        {showsIssues && (
          <IssuesPanel
            at={desk.at.issues}
            isUnder={desk.under.includes('issues')}
            report={props.keptReport}
            onGo={goTo}
            onFix={fix}
            onClose={() => show('issues', false)}
          />
        )}
        {showsFingering && (
          <Fingering
            room={room}
            isMovable={!isPhone}
            desk={desk}
            deskWith={(side) => deskWith({ fingering: side })}
            onCovers={setUnderFingering}
            onClose={() => show('fingering', false)}
          />
        )}
        {showsPiano && (
          <PianoWindow
            run={run}
            hasKeyboardUnder={tab === 'notes'}
            room={room}
            isMovable={!isPhone}
            desk={desk}
            deskWith={(side) => deskWith({ piano: side })}
            onCovers={setUnderPiano}
            onClose={shell.togglePiano}
          />
        )}
        {finding && hasKeyboard && (
          <FindLine
            where={whereNow()}
            room={room}
            onCovers={setLineCovers}
            onRun={run}
            onRefused={(why, offer) =>
              update((editor) => refuse(editor, why, offer))
            }
            onClose={() => setFinding(false)}
          />
        )}
      </div>
      <div className="foot">
        {isTextOpen && <VerseText />}
        {!isFull && !isTextOpen && (
          <div
            className="under-score"
            data-over-page={isRowOver || undefined}
            ref={tellRowHeight}
          >
            {tab && <Keyboard run={run} tab={tab} hasPiano={showsPiano} />}
            {isByTouch && !tab && (
              <ScoreBar
                run={run}
                isShown={{ piano: showsPiano, panel: isFingeringOn }}
                onFull={toggleFull}
                onChange={(button) => setHeld(heldAtUsualPlace(button))}
              />
            )}
            {isComparing && !isShortOfRoom && <CompareBar run={run} />}
          </div>
        )}
        {(isByTouch || held?.place === 'pointer') && !isTextOpen && (
          <CircleTools run={run} held={held} onHold={setHeld} />
        )}
        {!reading && (!isByTouch || hasKeyboard) && (
          <StatusLine
            hints={settings.hints === 'shown'}
            chordKeys={settings.chordKeys}
            playing={playing}
            linked={props.linked !== undefined}
            run={run}
          />
        )}
      </div>
      {mode !== 'view' && (
        <>
          <PictureMenu menu="marks" run={run} about="marks" />
          <PictureMenu menu="measure" run={run} />
          <PictureMenu menu="start" run={run} />
          <PictureMenu menu="more" run={run} />
        </>
      )}
      <TransposePanel run={run} />
      <Help where={whereNow()} Entries={HelpEntries} />
      <PlayIn />
      <LookUp />
      <ThisScore
        run={run}
        isLinked={props.linked !== undefined}
        issues={isIssuesOn}
      />
      <PartAsScore
        open={partAsScore.open}
        standsUnder={OPTIONS}
        onMade={openStored}
      />
      {finding && !hasKeyboard && (
        <Palette
          where={whereNow()}
          onRun={run}
          onClose={() => setFinding(false)}
        />
      )}
    </div>
  )
}
