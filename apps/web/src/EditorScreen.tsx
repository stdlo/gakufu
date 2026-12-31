import {
  measureNumbers,
  setInstrument,
  type ImportReport,
  type Instrument,
  type Score,
} from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUnsaved } from './autosave.ts'
import { keepAwake } from './awake.ts'
import { ChangeBar } from './circle/ChangeBar.tsx'
import type { Held } from './circle/circles.ts'
import { CircleButton, CircleTools } from './circle/CircleTools.tsx'
import { useCircle } from './circle/hasCircle.ts'
import { NOTHING } from './clearOfWork.ts'
import { CommandMenu } from './CommandMenu.tsx'
import { HelpEntries } from './Help.tsx'
import { Help } from './HelpPopover.tsx'
import { EditBar, MorePanel, TopBar, TransposePanel } from './Bars.tsx'
import type { KeptReport, Named } from './db.ts'
import { arrange, type Side } from './desk.ts'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import { OPTIONS } from './Options.tsx'
import { useSettings } from './settings.ts'
import type { Command, Shell } from './command.ts'
import {
  commandById,
  commandFor,
  isOffered,
  keyOf,
  keysOf,
  refuseUnoffered,
  whereOf,
} from './lookup.ts'
import { goToIssue } from './issueActions.ts'
import {
  KEEP_FIRST,
  NORMAL,
  partAtSelection,
  refuse,
  type Editor,
} from './editor.ts'
import { Fingering } from './Fingering.tsx'
import { ImportedChanges } from './ImportedChanges.tsx'
import { SOUNDFONT_FILE } from './ImportedSounds.tsx'
import { jumpNotice } from './jumps.ts'
import { keepingTyped } from './keepingTyped.ts'
import { Kit } from './Kit.tsx'
import { keyInWords } from './keyNames.ts'
import { isShortcutElsewhere, unboundNotice, unboundOffer } from './keys.ts'
import { isCovered, staysOver } from './leaving.ts'
import { LookUp, LOOK_UP } from './LookUp.tsx'
import { loadSongs } from './lazy.ts'
import { LinkedBar } from './LinkedBar.tsx'
import { ListBar, wayBack, type ReadIn } from './ListBar.tsx'
import { listAddress } from './lists.ts'
import { endTyping, isReading, isTyping, setEditing, touch } from './modes.ts'
import { duplicate } from './newScores.ts'
import { Palette, type Listed } from './Palette.tsx'
import { PartAsScore, usePartAsScore } from './PartAsScore.tsx'
import { changeInstrument } from './partChanges.ts'
import {
  fetchSound,
  isPlaying,
  stopPlayback,
  togglePlayback,
  toggleRepeating,
  usePlaying,
} from './playback.ts'
import { changeInSight } from './placeInSight.ts'
import { strike } from './piano/hand.ts'
import { PianoWindow } from './piano/PianoWindow.tsx'
import { typedMidi } from './piano/typedKeys.ts'
import { PlayIn } from './PlayIn.tsx'
import { turnPage } from './reading.ts'
import { dropPlayIn, stopPlayIn } from './playIn.ts'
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
import { UnderBar, useAtMouse } from './UnderBar.tsx'
import { IssuesPanel } from './Issues.tsx'
import { issuesOf, type Issue } from './issues.ts'
import { VerseText } from './VerseText.tsx'
import {
  dropVerseText,
  keepVerseText,
  openText,
  shownScore,
} from './verseText.ts'
import { TypedLine } from './TypedLine.tsx'
import { getEditor, update, useEditor } from './store.ts'
import { isInTools } from './tools/address.ts'
import { isUnkept } from './unkept.ts'
import { useHasKeyboard, usePointer } from './pointer.ts'
import { TouchBar } from './TouchBar.tsx'
import { bothCovered } from './windowBox.ts'
import { opensClear, useSideWidth } from './usualSizes.ts'
import { isPhoneSized } from './screenSizes.ts'
import { useStandsAt } from './windowPlace.ts'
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
// changes the score: this turns editing on as well, which brings the bar or
// the kit that has Undo.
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

const ALWAYS_PIANO = 'The piano stays while notes are written.'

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
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const hasGuitar = useEditor((editor) =>
    editor.score.parts.some((part) => part.instrument === 'guitar'),
  )
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const [palette, setPalette] = useState<Listed>()
  const [typedLine, setTypedLine] = useState(false)
  const playing = usePlaying()
  const source = useSource()
  // What is beside the score. The fingering starts open on a guitar score,
  // where it shows the neck, but only where it takes nothing from the music.
  const [hasFingering, setHasFingering] = useState(
    () => hasGuitar && !source?.shown && opensClear(),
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
  const isByTouch = usePointer() === 'touch'
  const isAtMouse = useAtMouse(mode !== 'view')
  const hasKeyboard = useHasKeyboard()
  const showsPages = source?.shown === true && !reading
  const showsIssues = hasIssues && !reading
  const isFingeringOn = hasFingering && !(isPhone && hasIssues)
  const showsFingering = isFingeringOn && !reading
  // By touch the circle of choices takes the place of the rows of tools for
  // notes and measures. What is held has it open.
  const usesCircle = useCircle()
  const hasCircle = isByTouch && usesCircle
  const [held, setHeld] = useState<Held>()
  const staysForFinger =
    isByTouch && mode === 'notes' && !(hasFingering && instrument === 'guitar')
  const showsPiano = (hasPiano || staysForFinger) && !reading && !isTextOpen
  const issueCount = useEditor((editor) => issuesOf(editor.score).length)
  // The import report is a way in to the list until the list is open.
  const isWayIn = !hasIssues && issueCount > 0
  const unsaved = useUnsaved()
  const print = usePrint(sayRefused)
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

  // Opens the score before or after this one in its list, in this one's
  // place, so that going back leaves the list. With none, it says so.
  function openNeighbour(direction: 1 | -1) {
    const { list } = props
    const neighbour = direction === 1 ? list?.place.next : list?.place.previous
    if (list && neighbour) {
      location.replace(listAddress(list.id, neighbour.id))
      return
    }
    const end = direction === 1 ? 'The last of the list.' : 'The first of it.'
    update((editor) => refuse(editor, list ? end : 'Not read in a list.'))
  }

  // A score opened by the library's "Export PDF" is printed at once.
  useEffect(() => {
    if (takePrintRequest(id)) print()
  }, [id, print])

  const shell: Shell = {
    togglePlayback: () => {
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
    openPalette: () => {
      prepareToShare()
      setPalette('commands')
    },
    openKeys: () => setPalette('keys'),
    openLine: () => setTypedLine(true),
    toggleSidePanel: () => show('fingering', !isFingeringOn),
    toggleIssues: () => {
      if (!hasIssues && issueCount > 0) showSourceBeside()
      show('issues', !hasIssues)
    },
    togglePiano: () => {
      if (staysForFinger) update((editor) => refuse(editor, ALWAYS_PIANO))
      else show('piano', !hasPiano)
    },
    showPiano: () => show('piano', true),
    hearSelected,
    openLookUp: () => document.getElementById(LOOK_UP)?.showPopover(),
    openOptions: () => document.getElementById(OPTIONS)?.showPopover(),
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
      location.hash = wayBack(props.list)?.to ?? '#/'
    },
    turnPage: (direction) => {
      // While a list is read, the page after a score's last is the next
      // score's first. A score that is being edited is not left by a turn.
      if (turnPage(direction) || !props.list) return
      if (getEditor().mode.name === 'view') openNeighbour(direction)
    },
    openNeighbour,
    openHelp: () => document.getElementById('help')?.showPopover(),
  }

  // A kit opens with nothing playing: what is heard would move on from what is
  // being changed, and only a note's kit has the button that stops it.
  const hasKit = isByTouch && mode !== 'view'
  useEffect(() => {
    if (hasKit) stopPlayback()
  }, [hasKit, mode])

  // The letters are the keys of a piano that is shown.
  useEffect(() => {
    if (!showsPiano) update((editor) => endTyping(editor))
  }, [showsPiano])

  // The score falls silent where the tools are opened over it, and hears no more
  // of what is played, which is for them.
  useEffect(() => {
    const onHash = () => {
      if (!isInTools(location.hash)) return
      stopPlayback()
      stopPlayIn()
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // A take or step entry ends with the score it is played into.
  useEffect(() => dropPlayIn, [])

  // Where a key or a command is run: where the editor is, and how Options
  // has one note of a chord reached and the arrow keys read.
  const whereNow = () => ({
    ...whereOf(getEditor()),
    chordKeys: settings.chordKeys,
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
      keepingTyped((editor) =>
        changeInSight(editor, (from) => edit(from, answer)),
      )
    } else {
      keepTyped()
      // What the key before was told is gone, as it is at a change.
      update((editor) => editor)
    }
    act?.(shell)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Saving a copy works wherever the keys are going, a text box
      // included, in place of the browser saving the page.
      const save = commandById('saveCopy')
      if (keyOf(event) === save.key) {
        event.preventDefault()
        run(save)
        return
      }
      // Escape does one thing. It ends a take or step entry, or one that is
      // starting, wherever the keys are going, and does nothing while a
      // recording is written down; or else what the control
      // with the focus has it do; or else it closes what stays open over
      // the score.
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
        if (!event.repeat) strike(played, event.timeStamp)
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

  const onBar = {
    run,
    back: wayBack(props.list),
    sidePanel: isFingeringOn,
    piano: showsPiano,
    issues: hasIssues,
  }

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
      fingering:
        showsFingering && fingering !== 'float' ? fingering : undefined,
      fingeringWidth,
      piano: showsPiano && piano === 'bottom',
    })
  }
  const desk = deskWith({})
  const room = useRef<HTMLDivElement>(null)
  const [underFingering, setUnderFingering] = useState(NOTHING)
  const [underPiano, setUnderPiano] = useState(NOTHING)
  const covered = useMemo(
    () => bothCovered(underFingering, underPiano),
    [underFingering, underPiano],
  )

  return (
    <div
      className="editor"
      data-mode={mode}
      data-help={isByTouch ? 'touch' : mode}
      data-reading={reading || undefined}
      data-typing={typing || undefined}
    >
      {!isByTouch && (
        <TopBar {...onBar} playing={playing} listing={palette !== undefined} />
      )}
      {!isByTouch && <EditBar run={run} />}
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
      {props.report && (props.report.items.length > 0 || isWayIn) && (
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
        {source && showsPages && (
          <SourcePane source={source} at={desk.at.pages} />
        )}
        <div className="stage">
          <ScoreSurface
            onIssue={(issue) => {
              show('issues', true)
              goTo(issue)
            }}
            keepsPlace={props.list !== undefined}
            covered={covered}
            onHold={hasCircle ? setHeld : undefined}
            onTurn={shell.turnPage}
            onSwipe={(direction) => {
              if (props.list) openNeighbour(direction)
            }}
          />
          <div className="window-room" ref={room} />
          {isAtMouse && !isByTouch && !isTextOpen && <UnderBar run={run} />}
          {isByTouch && !hasKeyboard && <Saying run={run} />}
          {hasCircle &&
            !reading &&
            !isTextOpen &&
            mode !== 'lyrics' &&
            mode !== 'chords' && <CircleButton onHold={setHeld} />}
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
            hasKit={hasKit && mode === 'notes'}
            room={room}
            isMovable={!isPhone}
            desk={desk}
            deskWith={(side) => deskWith({ piano: side })}
            onCovers={setUnderPiano}
            onClose={shell.togglePiano}
          />
        )}
      </div>
      <div className="foot">
        {isTextOpen && <VerseText />}
        {!reading && !isTextOpen && (
          <div className="under-score">
            {hasKit &&
              (hasCircle && (mode === 'normal' || mode === 'measures') ? (
                <ChangeBar run={run} mode={mode} piano={showsPiano} />
              ) : (
                <Kit run={run} mode={mode} hasPiano={showsPiano} />
              ))}
            {isByTouch && mode === 'view' && <TouchBar {...onBar} />}
          </div>
        )}
        {hasCircle && !reading && !isTextOpen && (
          <CircleTools run={run} held={held} onHold={setHeld} />
        )}
        {props.list && !hasKit && (
          <ListBar title={title} list={props.list} onOpen={openNeighbour} />
        )}
        {typedLine && (
          <TypedLine
            onRun={run}
            onRefused={(why) => update((editor) => refuse(editor, why))}
            onClose={() => setTypedLine(false)}
          />
        )}
        {(!isByTouch || hasKeyboard) && (
          <StatusLine
            hints={settings.hints === 'shown'}
            chordKeys={settings.chordKeys}
            playing={playing}
            linked={props.linked !== undefined}
            run={run}
          />
        )}
      </div>
      {mode !== 'view' && <MorePanel run={run} />}
      {mode !== 'view' && <TransposePanel run={run} />}
      {mode !== 'view' && (
        <>
          <CommandMenu place="measure" title="Measure" run={run} />
          <CommandMenu place="marks" title="Marks" run={run} about="marks" />
          <CommandMenu place="octaves" title="Octave lines" run={run} />
          <CommandMenu place="rests" title="Rests" run={run} />
        </>
      )}
      <Help run={run} Entries={HelpEntries} />
      <PlayIn />
      <LookUp />
      <ThisScore
        run={run}
        isLinked={props.linked !== undefined}
        issues={hasIssues}
      />
      <PartAsScore
        open={partAsScore.open}
        standsUnder={OPTIONS}
        onMade={openStored}
      />
      {palette && (
        <Palette
          listed={palette}
          where={{
            mode,
            instrument,
            chordKeys: settings.chordKeys,
            arrows: settings.arrows,
            isReading: reading,
            isTyping: typing,
          }}
          onRun={run}
          onClose={() => setPalette(undefined)}
        />
      )}
    </div>
  )
}
