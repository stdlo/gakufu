import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, mock, test } from 'node:test'
import {
  addNote,
  deleteEvents,
  eventAt,
  isCompared,
  markUnsure,
  newScore,
  odeToJoy,
  setCompared,
  parsePitchClass,
  partAt,
  performScore,
  scoreFromFile,
  scoreToFile,
  setClef,
  setChordSymbol,
  setDuration,
  setDynamic,
  setLyric,
  setNotes,
  setMeasureMeta,
  setPickup,
  setRecorderSize,
  setTime,
  staffLine,
  staffMeasureAt,
  sungPlaces,
  TICKS_PER_QUARTER,
  unsureOfTakes,
  versesText,
  voiceAt,
  writeEvents,
  writeLine,
  type Event,
  type EventRef,
  type Instrument,
  type Note,
  type Part,
  type Score,
  type Step,
} from '@gakufu/core'
import {
  addMeasure,
  finger,
  hold,
  pitchAlter,
  pitchOctave,
  pitchSteps,
  remove,
  removeMeasures,
  slur,
  transpose,
} from '../src/changes.ts'
import {
  changeInstrument,
  changeRecorderSize,
  showRecorderSystem,
} from '../src/partChanges.ts'
import { invertSelected, replaceChord } from '../src/chordShapes.ts'
import { choosePlace, letGoOfCopied } from '../src/carrying.ts'
import { cut, copy, paste } from '../src/clipboard.ts'
import { changeInSight, setLooker } from '../src/placeInSight.ts'
import { graceTyped } from '../src/graceChanges.ts'
import {
  apply,
  commit,
  display,
  openScore,
  pickedNote,
  redo,
  refuse,
  selected,
  selectedMeasures,
  single,
  undo,
  MODE_WORD,
  type Editor,
  type ModeName,
} from '../src/editor.ts'
import {
  enterChords,
  enterLyrics,
  setEditing,
  setReading,
  toggleStacking,
  toggleTyping,
  touch,
  toggleNotes,
  toNormal,
} from '../src/modes.ts'
import { selectingInWords, toggleSelecting } from '../src/selecting.ts'
import {
  goToMeasure,
  goToHand,
  move,
  moveMeasure,
  moveStaff,
  openedAt,
  select,
  selectBothStaves,
  selectMeasure,
  selectMeasureTowards,
  restOn,
  selectTowards,
  setVoice,
} from '../src/selection.ts'
import { bendTyped } from '../src/guitarChanges.ts'
import {
  addAbove,
  pick,
  pickStep,
  pressOn,
  stepThroughChord,
  removePicked,
  tapOn,
} from '../src/chordNotes.ts'
import { statusOf } from '../src/statusWords.ts'
import { replaced } from '../src/writingPlace.ts'
import { getEditor, setEditor, update } from '../src/store.ts'
import {
  insertNotes,
  pickOnNeck,
  placeNote,
  playNote,
  tie,
  typeChordNote,
  typeLetter,
  typeKeys,
  typeRest,
} from '../src/entry.ts'
import {
  setBase,
  stepLength,
  stepNeeds,
  toggleDot,
  toggleTriplet,
} from '../src/lengths.ts'
import {
  changePassage,
  passagesDrawnTo,
  endRepeating,
  startRepeating,
} from '../src/passage.ts'
import { takeStart } from '../src/take.ts'
import { COMMANDS } from '../src/commands.ts'
import {
  asTool,
  commandById,
  commandFor,
  commandOn,
  refuseUnoffered,
  whereOf,
  isOffered,
  isOwn,
  keyOf,
  keysOf,
  keysText,
  type KeyPress,
  type Where,
} from '../src/lookup.ts'
import { partInWords } from '../src/instrument.ts'
import { fingersDetail } from '../src/fingers.ts'
import { keyName } from '../src/keyNames.ts'
import {
  hintsIn,
  isShortcutElsewhere,
  keysIn,
  unboundNotice,
  unboundOffer,
} from '../src/keys.ts'
import { ENTRIES, type HelpEntry } from '../src/helpEntries.ts'
import { isFound, keysHere } from '../src/helpTold.ts'
import { readLine } from '../src/line.ts'
import { measureList, measuresDetail } from '../src/measures.ts'
import {
  currentIssue,
  fixesFor,
  passIssue,
  stepIssue,
} from '../src/issueActions.ts'
import { wrongLength } from '../src/findings.ts'
import { issuesOf } from '../src/issues.ts'
import { choicesFound } from '../src/choices.ts'
import {
  compareSpan,
  comparedInWords,
  offerComparing,
  startComparing,
} from '../src/comparing.ts'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import {
  caretAt,
  changeVerse,
  dropVerseText,
  fitOf,
  keepVerseText,
  moveVerse,
  openText,
  openVerseText,
  shownScore,
  typeVerseText,
  whereAt,
} from '../src/verseText.ts'
import { README, withKeys } from '../../../tools/readme-keys.ts'
import { accompaniment } from '../../../packages/core/test/accompaniment.ts'
import {
  pageAsRead,
  writtenIn,
} from '../../../packages/core/test/pageAsRead.ts'

// Node has no pointer, so the tests say which the device has: a mouse, but
// where one says a finger.
let mainPointer = 'fine'
Object.assign(globalThis, {
  window: {
    matchMedia: (query: string) => ({
      matches: query === `(pointer: ${mainPointer})`,
    }),
  },
})

// A new score for a soprano recorder, in G.
function sopranoScore(measures: number): Score {
  return newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 1, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures,
  })
}

// A score with no notes yet, in Normal in place of Notes, which it opens in.
function normalOn(score: Score): Editor {
  return toNormal(openScore(score))
}

// An alto recorder score in Normal: one staff in a plain treble clef, so a
// typed note is stored at the pitch its place on the staff reads.
function blank(measures = 2): Editor {
  const alto = setRecorderSize(sopranoScore(measures), 0, 'alto')
  assert.ok(alto)
  return normalOn(alto)
}

// The first voice of a measure as 'G4:quarter' or 'r:half', chords
// joined with '+', a dot as '.', a triplet as '3', a tie as '~'.
function written(score: Score, measure: number, staff = 0): string[] {
  const voice = voiceAt(score, { part: 0, staff, measure, voice: 0 })
  return voice.events.map((event) => {
    const names =
      event.notes
        .map((n) => n.step + ['bb', 'b', '', '#', '##'][n.alter + 2] + n.octave)
        .join('+') || 'r'
    const tie = event.notes.some((n) => n.tieToNext) ? '~' : ''
    const { base, dots, tuplet } = event.duration
    return `${names}:${base}${'.'.repeat(dots)}${tuplet ? '3' : ''}${tie}`
  })
}

function type(editor: Editor, ...steps: Step[]): Editor {
  let next = editor
  for (const step of steps) next = typeLetter(next, step)
  return next
}

function eventOf(measure: number, event: number): EventRef {
  return { part: 0, staff: 0, measure, voice: 0, event }
}

test('letters typed in Notes write a melody near the note before', () => {
  const editor = type(toggleNotes(blank()), 'G', 'A', 'B', 'C')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'C5:quarter',
  ])
  assert.equal(editor.cursor.measure, 1)
  assert.equal(editor.cursor.tick, 0)
})

test('a typed letter takes the sharp its key signature gives it', () => {
  const editor = type(toggleNotes(blank()), 'E', 'F')
  assert.deepEqual(written(editor.score, 0), [
    'E5:quarter',
    'F#5:quarter',
    'r:half',
  ])
})

test('after a note placed by a click is undone, the next is written where it was, stacked or not', () => {
  const start = keyed(blank(), 'n', 'g', 'a')
  const place = { part: 0, staff: 0, measure: 1, voice: 0, tick: 0 }
  const undone = undo(placeNote(start, place, 4))
  assert.deepEqual(undone.selection?.head, eventOf(1, 0))
  const editor = type(toggleStacking(undone), 'C')
  assert.deepEqual(written(editor.score, 0), written(start.score, 0))
  assert.equal(written(editor.score, 1)[0], 'C5:quarter')
})

test('Notes begun on a note keeps its length, so a pitch put right changes no other note', () => {
  const wrong = keyed(blank(), 'n', 'g', 'a', 'b', 'c', '7', 'g', 'Escape')
  const editor = keyed(select(wrong, eventOf(0, 1)), 'n', 'f')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'F#4:quarter',
    'B4:quarter',
    'C5:quarter',
  ])
  // An empty measure's rest says nothing of the next note's length.
  const half = keyed(blank(), '6', 'Escape')
  assert.equal(keyed(half, 'n').duration.base, 'half')
})

test('letters do nothing outside Notes', () => {
  const before = blank()
  assert.equal(typeLetter(before, 'G').score, before.score)
})

test('a length chosen first applies to the notes typed after it', () => {
  let editor = toggleNotes(blank())
  editor = type(setBase(editor, 'half'), 'G')
  editor = type(toggleDot(setBase(editor, 'quarter')), 'A')
  editor = typeRest(setBase(editor, 'eighth'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:half',
    'A4:quarter.',
    'r:eighth',
  ])
})

test('the arrow keys move the note just typed, and the next one follows it', () => {
  let editor = type(toggleNotes(blank()), 'G')
  editor = pitchSteps(editor, 2)
  editor = type(editor, 'C')
  assert.deepEqual(written(editor.score, 0), [
    'B4:quarter',
    'C5:quarter',
    'r:half',
  ])
})

test('shift and a letter stack a note onto the one just typed', () => {
  let editor = type(toggleNotes(blank()), 'G')
  editor = typeChordNote(editor, 'B')
  editor = typeChordNote(editor, 'D')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
})

// Notes mode with stacking on, and these letters typed.
function stacked(measures: number, ...steps: Step[]): Editor {
  return type(toggleStacking(toggleNotes(blank(measures))), ...steps)
}

test('while stacking, letters stack into one chord until the cursor goes on', () => {
  let editor = stacked(2, 'G', 'B', 'D')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = type(move(editor, 'right'), 'A', 'C')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'A4+C5:quarter',
    'r:half',
  ])
})

test('a stacked letter goes above the chord, and the same letter is its octave', () => {
  const editor = stacked(2, 'C', 'G', 'C')
  assert.deepEqual(written(editor.score, 0), [
    'C5+G5+C6:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('Chord is named as a part of Notes on the status line, and leaving Notes ends it', () => {
  const stacking = keyed(blank(), 'n', 'o')
  assert.deepEqual(statusOf(stacking, 'keys'), {
    word: 'Notes',
    isSelecting: false,
    part: 'Chord',
    detail: 'notes go into one chord',
  })
  assert.equal(statusOf(keyed(stacking, 'o'), 'keys').part, undefined)
  const back = keyed(stacking, 'Escape', 'n')
  assert.deepEqual(back.mode, { name: 'notes', stacking: false })
  // One note of the chord being stacked is named beside it.
  const picked = keyed(stacking, 'c', 'e', ',')
  assert.equal(statusOf(picked, 'keys').part, 'Chord · One note')
})

test('stacking turned on after a note stacks onto it, whether it was just written or gone back to', () => {
  const chord = ['C5+E5+G5:quarter', 'r:quarter', 'r:half']
  const one = type(toggleNotes(blank()), 'C')
  assert.deepEqual(written(type(toggleStacking(one), 'E', 'G').score, 0), chord)
  const back = toggleStacking(move(one, 'left'))
  assert.deepEqual(written(type(back, 'E', 'G').score, 0), chord)
})

test('while stacking, going back to a chord stacks onto it again', () => {
  const editor = type(move(stacked(2, 'C', 'E'), 'left'), 'G')
  assert.deepEqual(written(editor.score, 0), [
    'C5+E5+G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('while stacking, Delete takes the chord that was gone back to or tapped, and not the note before it', () => {
  const three = type(toggleNotes(blank()), 'D', 'E', 'F')
  const left = ['D5:quarter', 'r:quarter', 'F#5:quarter', 'r:quarter']
  const back = toggleStacking(move(move(three, 'left'), 'left'))
  assert.deepEqual(written(remove(type(back, 'G')).score, 0), left)
  const second = { ...three.cursor, measure: 0, tick: 6720 }
  const tapped = placeNote(toggleStacking(three), second, 8)
  assert.equal(written(tapped.score, 0)[1]?.includes('+'), true)
  assert.deepEqual(written(remove(tapped).score, 0), left)
})

test('while stacking, Delete right after a chord is written takes that chord', () => {
  const editor = remove(stacked(2, 'C', 'E'))
  assert.deepEqual(written(editor.score, 0), [
    'r:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('while stacking, a chord moved by a step or an octave takes the next letter', () => {
  const step = type(pitchSteps(stacked(2, 'C', 'E'), 1), 'A')
  assert.equal(written(step.score, 0)[0], 'D5+F#5+A5:quarter')
  const octave = type(pitchOctave(stacked(2, 'C', 'E'), 1), 'G')
  assert.equal(written(octave.score, 0)[0], 'C6+E6+G6:quarter')
})

test('a piano key writes its own pitch, spelled in the key, and stacking adds it where a letter would go', () => {
  const one = typeKeys(toggleNotes(blank()), [66])
  assert.deepEqual(written(typeKeys(one, [82]).score, 0), [
    'F#4:quarter',
    'A#5:quarter',
    'r:half',
  ])
  const onPiano = typeKeys(toggleNotes(piano()), [66])
  const chord = typeKeys(typeKeys(toggleStacking(onPiano), [57]), [62])
  assert.deepEqual(written(chord.score, 0), [
    'A3+D4+F#4:quarter',
    'r:quarter',
    'r:half',
  ])
  const again = typeKeys(chord, [62])
  assert.equal(again.score, chord.score)
  assert.equal(again.notice, 'D4 is in the chord already.')
  const viewing = setEditing(blank(), false)
  assert.equal(typeKeys(viewing, [60]).score, viewing.score)
})

test('piano keys held together write one chord, taken back by one Undo', () => {
  const before = toggleNotes(piano())
  const chord = typeKeys(before, [72, 65, 69])
  assert.deepEqual(written(chord.score, 0), [
    'F4+A4+C5:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(chord.cursor.tick, TICKS_PER_QUARTER)
  assert.equal(undo(chord).score, before.score)
})

test('each hand goes on where it left off writing, and Undo takes that back too', () => {
  const hands = (editor: Editor) =>
    [0, 1].map((staff) =>
      written(editor.score, 0, staff).filter((note) => !note.startsWith('r:')),
    )
  const right = [60, 62].reduce(
    (editor, midi) => typeKeys(editor, [midi]),
    toggleNotes(piano()),
  )
  const left = typeKeys(goToHand(right, 1), [48])
  const back = typeKeys(goToHand(left, 0), [64])
  assert.deepEqual(hands(back), [
    ['C4:quarter', 'D4:quarter', 'E4:quarter'],
    ['C3:quarter'],
  ])
  assert.deepEqual(hands(typeKeys(goToHand(back, 1), [50])), [
    ['C4:quarter', 'D4:quarter', 'E4:quarter'],
    ['C3:quarter', 'D3:quarter'],
  ])
  const fromNormal = goToHand(goToHand(toNormal(left), 0), 1)
  assert.deepEqual(hands(typeKeys(goToHand(fromNormal, 0), [64])), hands(back))
  // With E4 and C3 undone, the left hand has written nothing, and the right
  // has D4 last. A note taken back is not gone past either.
  const undone = goToHand(goToHand(undo(undo(back)), 1), 0)
  assert.equal(undone.cursor.tick, 2 * TICKS_PER_QUARTER)
  const taken = goToHand(goToHand(remove(right), 1), 0)
  assert.equal(taken.cursor.tick, TICKS_PER_QUARTER)
})

test('a hand goes on after a note that was made longer since it left off', () => {
  const right = [60, 62].reduce(
    (editor, midi) => typeKeys(editor, [midi]),
    toggleNotes(piano(2)),
  )
  for (const [base, first, second] of [
    ['half', ['C4:quarter', 'D4:half', 'E4:quarter'], ['r:whole']],
    [
      'whole',
      ['C4:quarter', 'D4:quarter~', 'D4:half~'],
      ['D4:quarter', 'E4:quarter', 'r:half'],
    ],
  ] as const) {
    const longer = toggleNotes(setBase(toNormal(right), base))
    const left = goToHand(setBase(longer, 'quarter'), 1)
    const back = typeKeys(goToHand(left, 0), [64])
    assert.deepEqual(written(back.score, 0), first)
    assert.deepEqual(written(back.score, 1), second)
  }
})

test('while stacking, each letter, piano key, and fret goes into the one chord, and the place stays until a move or stacking is turned off', () => {
  const place = eventOf(0, 0)
  let editor = keyed(piano(), 'n', 'o', 'c')
  const { cursor } = editor
  for (const [put, chord] of [
    [(e: Editor) => keyed(e, 'e'), 'C5+E5:quarter'],
    [(e: Editor) => typeKeys(e, [79]), 'C5+E5+G5:quarter'],
    [(e: Editor) => typeKeys(e, [48]), 'C3+C5+E5+G5:quarter'],
    [(e: Editor) => keyed(e, 'b'), 'C3+C5+E5+G5+B5:quarter'],
  ] as const) {
    editor = put(editor)
    assert.equal(written(editor.score, 0)[0], chord)
    assert.deepEqual(editor.selection?.head, place)
    assert.deepEqual(editor.cursor, cursor)
  }
  const [, moved] = written(keyed(editor, 'ArrowRight', 'd', 'f').score, 0)
  assert.equal(moved, 'D5+F5:quarter')
  const [, off, next] = written(keyed(editor, 'o', 'd', 'f').score, 0)
  assert.deepEqual([off, next], ['D5:quarter', 'F5:quarter'])
  // A guitar's frets go in as its letters do.
  let fretted = keyed(guitar(), 'n', 'o', 'a')
  const fret = { step: 'C', alter: 0, octave: 5, string: 1 } as const
  fretted = keyed(
    pickOnNeck(fretted, fret, () => false),
    'e',
  )
  assert.equal(written(fretted.score, 0)[0], 'A3+C5+E5:quarter')
  assert.deepEqual(fretted.selection?.head, place)
})

test('the letter after a stacked chord goes nearest the note the chord was begun with', () => {
  const left = keyed(piano(), 'n', 'j', 'c', 'Shift+E', 'Shift+G', 'c')
  assert.deepEqual(written(left.score, 0, 1), [
    'C3+E3+G3:quarter',
    'C3:quarter',
    'r:half',
  ])
  const stacking = keyed(piano(), 'n', 'j', 'o', 'c', 'e', 'g', 'ArrowRight')
  assert.equal(written(keyed(stacking, 'd').score, 0, 1)[1], 'D3:quarter')
  // It is still the first once the chord is moved, made longer, or gone from
  // and come back to.
  const lower = keyed(piano(), 'n', 'j', 'c', 'Shift+E', 'Shift+G')
  const octave = keyed(lower, 'Ctrl+ArrowDown', 'd')
  assert.equal(written(octave.score, 0, 1)[1], 'D2:quarter')
  const longer = keyed(lower, 'Escape', '6', 'n', 'd')
  assert.equal(written(longer.score, 0, 1)[1], 'D3:half')
  const back = keyed(lower, 'ArrowLeft', 'ArrowRight', 'd')
  assert.equal(written(back.score, 0, 1)[1], 'D3:quarter')
})

test('while stacking, piano keys held together go in as one change, but for a note that is there already', () => {
  const one = typeKeys(toggleStacking(toggleNotes(piano())), [60])
  const chord = typeKeys(one, [67, 60, 64])
  assert.equal(written(chord.score, 0)[0], 'C4+E4+G4:quarter')
  assert.equal(undo(chord).score, one.score)
})

test('piano keys held together that the instrument can’t play together are refused', () => {
  const recorder = toggleNotes(blank())
  const two = typeKeys(recorder, [65, 69])
  assert.equal(two.score, recorder.score)
  assert.equal(two.notice, 'A recorder plays one note at a time.')
  const one = toggleStacking(typeKeys(recorder, [65]))
  const stacked = typeKeys(one, [69])
  assert.equal(stacked.score, one.score)
  assert.equal(stacked.notice, 'A recorder plays one note at a time.')
})

test('a piano key pressed in Normal goes to Notes, writes there, and says so', () => {
  const editor = typeKeys(blank(), [67])
  assert.equal(editor.mode.name, 'notes')
  assert.equal(written(editor.score, 0)[0], 'G4:quarter')
  assert.equal(
    editor.notice,
    'Notes is on: the piano’s keys write. Esc ends it.',
  )
  assert.equal(typeKeys(editor, [67]).notice, undefined)
})

test('in musical typing the letters are the piano’s and no commands, and Escape ends it and leaves Notes on', () => {
  const editor = toggleTyping(blank())
  const where = whereOf(editor)
  const titleOf = (key: string, held?: { shift?: true; ctrl?: true }) =>
    commandFor(press(key, held), where)?.title
  assert.equal(statusOf(editor, 'keys').part, 'Musical typing')
  for (const letter of ['a', 'w', 'i', 't', 'e', ';']) {
    assert.equal(titleOf(letter), undefined, letter)
  }
  assert.equal(titleOf('z'), 'Piano an octave lower')
  assert.equal(titleOf('x'), 'Piano an octave higher')
  // On a German keyboard Y is where Z is on others, and Z where Y is.
  const german = (key: string, code: string) =>
    commandFor(press(key, { code }), where)?.title
  assert.equal(german('y', 'KeyZ'), 'Piano an octave lower')
  assert.equal(german('z', 'KeyY'), undefined)
  assert.equal(titleOf('Tab'), 'Tie, in musical typing')
  assert.equal(titleOf('4'), 'Length: eighth note')
  assert.equal(titleOf('0'), 'Rest')
  assert.equal(titleOf('s', { shift: true }), 'Staccato')
  assert.equal(titleOf('z', { ctrl: true }), 'Undo')
  assert.equal(unboundNotice(press('q'), where), 'Q is no key of the piano.')
  const ended = keyed(editor, 'Escape')
  assert.deepEqual(ended.mode, { name: 'notes', stacking: false })
  assert.equal(commandFor(press('z'), whereOf(ended))?.title, 'View mode')
})

// Notes given as 'G3 C4 E4'.
function pitched(text: string): Note[] {
  return text.split(' ').map((name) => {
    const pitch = parsePitchClass(name)?.pitch
    assert.ok(pitch)
    return { ...pitch, octave: Number(name.at(-1)) }
  })
}

// A piano's grand staff with a chord cut by the barline into two tied pieces on
// the left hand's staff, fingered and accented, and selected.
function tiedChord(): Editor {
  const notes = pitched('C3 E3 G3').map((note, index): Note => ({
    ...note,
    finger: index === 0 ? 5 : 1,
  }))
  const { score } = writeEvents(
    piano(2).score,
    { part: 0, staff: 1, measure: 0, voice: 0, tick: 2 * TICKS_PER_QUARTER },
    [
      {
        duration: { base: 'whole', dots: 0 },
        notes,
        articulations: ['accent'],
      },
    ],
  )
  return select(setEditing(openScore(score), true), {
    part: 0,
    staff: 1,
    measure: 0,
    voice: 0,
    event: 1,
  })
}

function onLeftStaff(score: Score, measure: number): string[] {
  const part = partAt(score, 0)
  const left = { ...part, staves: part.staves.slice(1) }
  return written({ ...score, parts: [left] }, measure)
}

test('a chord turned to its next inversion keeps its staff, length, ties, and marks, but not its fingers, in one step', () => {
  const editor = tiedChord()
  const turned = invertSelected(editor, 1)
  assert.deepEqual(onLeftStaff(turned.score, 0), ['r:half', 'E3+G3+C4:half~'])
  assert.deepEqual(onLeftStaff(turned.score, 1), ['E3+G3+C4:half', 'r:half'])
  const head = turned.selection?.head
  assert.ok(head)
  const event = eventAt(turned.score, head)
  assert.deepEqual(event.articulations, ['accent'])
  assert.ok(event.notes.every(({ finger }) => finger === undefined))
  assert.equal(undo(turned).score, editor.score)
  assert.deepEqual(onLeftStaff(invertSelected(turned, -1).score, 0), [
    'r:half',
    'C3+E3+G3:half~',
  ])
})

test('another voicing takes the place of the selected chord whole, with more notes or fewer', () => {
  const editor = tiedChord()
  const at = editor.selection?.head
  assert.ok(at)
  const wider = replaceChord(editor, at, pitched('C3 E3 G3 C4'))
  assert.deepEqual(onLeftStaff(wider.score, 0), ['r:half', 'C3+E3+G3+C4:half~'])
  assert.deepEqual(onLeftStaff(wider.score, 1), ['C3+E3+G3+C4:half', 'r:half'])
  assert.equal(undo(wider).score, editor.score)
  const fewer = replaceChord(wider, at, pitched('C3 E3'))
  assert.deepEqual(onLeftStaff(fewer.score, 1), ['C3+E3:half', 'r:half'])
})

test('with no chord selected there is none to invert, and it says so', () => {
  const editor = type(toggleNotes(blank()), 'C')
  const refused = invertSelected(editor, 1)
  assert.equal(refused.score, editor.score)
  assert.equal(refused.notice, 'Select a chord to invert it.')
})

test('with stacking off again, each letter is the next note', () => {
  const editor = type(toggleStacking(stacked(2, 'G', 'B')), 'A', 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4:quarter',
    'A4:quarter',
    'B4:quarter',
    'r:quarter',
  ])
})

test('a chord stacked at the end of the score is followed by a new measure', () => {
  let editor = setBase(toggleStacking(toggleNotes(blank(1))), 'whole')
  editor = type(move(type(editor, 'G', 'B'), 'right'), 'A')
  assert.deepEqual(written(editor.score, 0), ['G4+B4:whole'])
  assert.deepEqual(written(editor.score, 1), ['A4:whole'])
})

test('stepping back onto a finished chord and on again leaves it whole', () => {
  let editor = move(move(stacked(2, 'G', 'B'), 'left'), 'right')
  editor = type(editor, 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4:quarter',
    'A4:quarter',
    'r:half',
  ])
})

test('a note typed after a chord was taken back has the length chosen for it', () => {
  let editor = setBase(remove(stacked(2, 'G', 'B')), 'half')
  editor = type(editor, 'A')
  assert.deepEqual(written(editor.score, 0), ['A4:half', 'r:half'])
})

test('a note typed after undoing a chord is written afresh, not stacked', () => {
  const editor = type(undo(undo(stacked(2, 'G', 'B'))), 'A', 'C')
  assert.deepEqual(written(editor.score, 0), [
    'A4+C5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('leaving Notes ends the chord, and going on from it skips nothing', () => {
  let editor = toggleNotes(toggleNotes(stacked(2, 'G', 'B')))
  editor = type(move(editor, 'right'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4:quarter',
    'A4:quarter',
    'r:half',
  ])
})

test('going on after a typed rest lands on the next beat, not the one after', () => {
  let editor = typeRest(move(stacked(2, 'G', 'B'), 'right'))
  editor = type(move(editor, 'right'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4:quarter',
    'r:quarter',
    'A4:quarter',
    'r:quarter',
  ])
})

test('a length that does not fit starts no chord', () => {
  const triplets = toggleTriplet(
    setBase(toggleStacking(toggleNotes(blank())), 'eighth'),
  )
  // A half note does not fit the second place of a triplet of eighths.
  const editor = setBase(move(type(triplets, 'G'), 'right'), 'half')
  const refused = type(editor, 'A')
  assert.equal(refused.score, editor.score)
  assert.equal(refused.chord, undefined)
})

test('a click on the chord being stacked adds to it, and one elsewhere starts another', () => {
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  let editor = placeNote(toggleStacking(toggleNotes(blank())), start, 8)
  editor = placeNote(editor, start, 6)
  assert.deepEqual(written(editor.score, 0), [
    'E4+G4:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = type(placeNote(editor, { ...start, tick: 13440 }, 6), 'B')
  assert.deepEqual(written(editor.score, 0), [
    'E4+G4:quarter',
    'r:quarter',
    'G4+B4:quarter',
    'r:quarter',
  ])
})

test('in Words and Chord names the moves go from note to note and skip rests', () => {
  const start = keyed(blank(), 'n', 'g', '0', 'a')
  const first = select(start, eventOf(0, 0))
  for (const enter of [enterLyrics, enterChords]) {
    const next = move(enter(first), 'right')
    assert.deepEqual(next.selection?.head, eventOf(0, 2))
    assert.deepEqual(move(next, 'left').selection?.head, eventOf(0, 0))
  }
})

test('the staff keys go to what is on the same beat of the other staff', () => {
  const piano = normalOn(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
  )
  let editor = type(toggleNotes(piano), 'G', 'A', 'B', 'C')
  editor = select(editor, { part: 0, staff: 1, measure: 0, voice: 0, event: 0 })
  editor = toggleNotes(type(setBase(editor, 'half'), 'C', 'E'))
  const upper = (event: number) => eventOf(0, event)
  const lower = (event: number) => ({ ...eventOf(0, event), staff: 1 })
  assert.deepEqual(
    moveStaff(select(editor, upper(2)), 1).selection?.head,
    lower(1),
  )
  assert.deepEqual(
    moveStaff(select(editor, upper(1)), 1).selection?.head,
    lower(0),
  )
  assert.deepEqual(
    moveStaff(select(editor, lower(1)), -1).selection?.head,
    upper(2),
  )
})

test('with nothing selected, the measure and staff keys start from the cursor', () => {
  let editor = setBase(toggleNotes(blank(2)), 'whole')
  editor = move(type(editor, 'G', 'A'), 'right')
  assert.equal(editor.selection, undefined)
  assert.deepEqual(moveMeasure(editor, -1).selection?.head, eventOf(0, 0))
  assert.deepEqual(selectMeasure(editor).selection?.head, eventOf(1, 0))
})

// Where a key is pressed: in a mode, on an instrument's staff.
// A mode, on a staff of an instrument: a recorder's unless said.
function at(mode: ModeName, instrument: Instrument = 'recorder'): Where {
  return { mode, instrument }
}

// A key press as a browser reports it.
function press(
  key: string,
  held: {
    code?: string
    alt?: true
    ctrl?: true
    shift?: true
    altGraph?: true
  } = {},
): KeyPress {
  return {
    key,
    code: held.code ?? '',
    altKey: held.alt ?? false,
    ctrlKey: held.ctrl ?? false,
    metaKey: false,
    shiftKey: held.shift ?? false,
    getModifierState: (name) => name === 'AltGraph' && held.altGraph === true,
  }
}

test('a key is named by what it types, however the keyboard reaches it', () => {
  assert.equal(keyOf(press('h', { shift: true })), 'Shift+H')
  assert.equal(keyOf(press('?', { shift: true })), '?')
  assert.equal(keyOf(press('ArrowUp', { alt: true })), 'Alt+ArrowUp')
  // A German Mac types a bracket with Option and a digit key.
  assert.equal(keyOf(press('[', { alt: true, code: 'Digit5' })), '[')
  // Windows reports AltGr as Ctrl and Alt together.
  assert.equal(
    keyOf(press(']', { ctrl: true, alt: true, altGraph: true })),
    ']',
  )
  // With Ctrl and Option a Mac types a sign where the digit is meant.
  assert.equal(
    keyOf(press('€', { ctrl: true, alt: true, code: 'Digit2' })),
    'Ctrl+Alt+2',
  )
})

test('each letter key runs what it stands for', () => {
  const titleFor = (key: string, shift?: true) =>
    commandFor(press(key, shift ? { shift } : {}), at('normal'))?.title
  assert.deepEqual(
    [
      titleFor('h'),
      titleFor('l'),
      titleFor('j'),
      titleFor('k'),
      titleFor('j', true),
      titleFor('k', true),
      titleFor('['),
      titleFor(']'),
      titleFor('m'),
      titleFor('i'),
      titleFor('u'),
      titleFor('w'),
      titleFor('q'),
      titleFor('?', true),
    ],
    [
      'Previous note',
      'Next note',
      'Staff below',
      'Staff above',
      'Down a step',
      'Up a step',
      'Previous measure',
      'Next measure',
      'Measures mode',
      'Notes mode',
      'Undo',
      'Words mode',
      'Chord names mode',
      'Help',
    ],
  )
  // Stacking is a switch of Notes mode, so its key is live only there.
  assert.equal(commandFor(press('o'), at('normal')), undefined)
  assert.equal(commandFor(press('o'), at('notes'))?.title, 'Write a chord')
})

const MODES = Object.keys(MODE_WORD) as ModeName[]
const INSTRUMENTS: Instrument[] = ['piano', 'guitar', 'recorder']

// The key into each mode from Normal.
const WAY_IN = {
  notes: 'n',
  fingers: '#',
  lyrics: 'w',
  chords: 'q',
  measures: 'm',
  view: 'z',
}

// An editor in Normal, gone to this mode.
function goTo(normal: Editor, mode: ModeName): Editor {
  return mode === 'normal' ? normal : keyed(normal, WAY_IN[mode])
}

// The editor after these keys, each doing what its command does where
// the editor then is. A key with no command there is told so.
function keyed(editor: Editor, ...keys: string[]): Editor {
  return keys.reduce((before, key) => {
    const [, ctrl, shift, plain = key] =
      /^(Ctrl\+)?(Shift\+)?(.+)$/.exec(key) ?? []
    const event = press(plain, {
      ...(ctrl && { ctrl: true }),
      ...(shift && { shift: true }),
    })
    const where = whereOf(before)
    const command = commandFor(event, where)
    const notice = unboundNotice(event, where)
    if (command?.edit) return command.edit({ ...before, notice: undefined }, '')
    return notice ? refuse(before, notice) : before
  }, editor)
}

// A recorder score in Normal with G, A, and B written and the A selected.
function melody(): Editor {
  const typed = type(toggleNotes(blank()), 'G', 'A', 'B')
  return select(toNormal(typed), eventOf(0, 1))
}

test('every mode is entered by its key from Normal, and Escape goes back', () => {
  const start = melody()
  const entered = (key: string) => keyed(start, key)
  assert.deepEqual(
    ['n', 'i', '#', 'w', 'q', 'm'].map((key) => entered(key).mode.name),
    ['notes', 'notes', 'fingers', 'lyrics', 'chords', 'measures'],
  )
  for (const key of ['n', '#', 'w', 'q', 'm']) {
    const back = keyed(entered(key), 'Escape')
    assert.deepEqual(back.mode, { name: 'normal' }, `after ${key}`)
    assert.equal(back.score, start.score)
  }
})

test('a mode is gone to straight from another by its key, except from a text box', () => {
  const through = keyed(melody(), 'n', '#', 'm', 'n', 'm', '#', 'w')
  assert.equal(through.mode.name, 'lyrics')
  // In the box every one of those keys is a letter.
  for (const key of ['n', '#', 'm', 'q']) {
    assert.equal(commandFor(press(key), at('lyrics')), undefined)
  }
})

test('a command its mode does not offer says where it works, and changes nothing', () => {
  const normal = melody()
  const rest = refuseUnoffered(commandById('rest'), normal)
  assert.equal(rest.score, normal.score)
  assert.equal(rest.notice, 'Not in Edit: “Rest” works in Notes.')
  const fingering = keyed(normal, '#')
  assert.equal(
    refuseUnoffered(commandById('finger-3'), fingering).notice,
    '“Finger 3” is for a piano staff.',
  )
  assert.equal(
    refuseUnoffered(commandById('length-half'), fingering).notice,
    'Not in Fingers: “Length: half note” works in Edit, Notes, or Measures.',
  )
  assert.equal(
    refuseUnoffered(commandById('rest'), keyed(normal, 'z')).notice,
    'Viewing. E to edit.',
  )
})

test('Escape goes from a mode to Normal and from Normal to View, where it stays', () => {
  const notes = keyed(blank(), 'n', 'g', 'a')
  const viewing = keyed(notes, 'Escape', 'Escape')
  assert.equal(viewing.mode.name, 'view')
  assert.equal(viewing.score, notes.score)
  assert.deepEqual(viewing.selection?.head, eventOf(0, 1))
  assert.deepEqual(keyed(viewing, 'Escape'), viewing)
  // With several notes selected it ends that first, in View too.
  const several = keyed(viewing, 'Shift+ArrowLeft', 'Escape')
  assert.equal(several.mode.name, 'view')
  assert.deepEqual(several.selection, single(eventOf(0, 0)))
})

test('each mode’s key goes there from View as from Normal, at the selected note, and Escape goes back by Normal', () => {
  const start = melody()
  const viewing = keyed(start, 'z')
  assert.equal(keyed(viewing, 'e').mode.name, 'normal')
  for (const [key, name] of [
    ['n', 'notes'],
    ['i', 'notes'],
    ['#', 'fingers'],
    ['w', 'lyrics'],
    ['q', 'chords'],
    ['m', 'measures'],
  ] as const) {
    const entered = keyed(viewing, key)
    const { mode, selection, cursor, duration } = keyed(start, key)
    assert.equal(entered.mode.name, name)
    assert.deepEqual(entered.mode, mode)
    assert.deepEqual(entered.selection, selection)
    assert.deepEqual(entered.cursor, cursor)
    assert.deepEqual(entered.duration, duration)
    assert.equal(entered.score, viewing.score)
    const back = keyed(entered, 'Escape')
    assert.equal(back.mode.name, 'normal')
    assert.equal(keyed(back, 'Escape').mode.name, 'view')
  }
  // No key of any command changes a score that is viewed, whatever a finger has
  // touched on it.
  const keys = new Set(COMMANDS.flatMap(keysOf))
  for (const touched of [
    viewing,
    touch(viewing, { name: 'normal' }),
    touch(viewing, { name: 'measures', staves: 'one' }),
  ]) {
    for (const key of keys) {
      assert.equal(keyed(touched, key).score, viewing.score, key)
    }
  }
})

test('a mode begins at the measure in sight where the selected note is off the screen, and leaving one goes nowhere', (t) => {
  t.after(() => setLooker(undefined))
  const start = select(editingOde(), eventOf(0, 0))
  const viewing = keyed(start, 'z')
  const enter = (editor: Editor, key: string) =>
    changeInSight(editor, (from) => keyed(from, key))
  // What the page answers while the selected note is on the screen.
  setLooker(() => undefined)
  assert.deepEqual(enter(viewing, 'e').selection, single(eventOf(0, 0)))
  // And while the first measure that is whole on it is the sixth.
  setLooker(() => 5)
  assert.deepEqual(enter(viewing, 'e').selection?.head, eventOf(5, 0))
  assert.deepEqual(enter(start, 'm').selection?.head, eventOf(5, 0))
  assert.deepEqual(enter(start, 'z').selection, start.selection)
  const notes = keyed(start, 'n')
  assert.deepEqual(enter(notes, 'Escape').selection, notes.selection)
  // Several notes are changed as a whole, wherever they are.
  const several = keyed(start, 'Shift+ArrowRight')
  assert.equal(enter(several, 'n').selection?.head.measure, 0)
  // A finger changes what it touched.
  mainPointer = 'coarse'
  t.after(() => {
    mainPointer = 'fine'
  })
  assert.deepEqual(enter(viewing, 'e').selection, single(eventOf(0, 0)))
})

test('N after Escape goes on after the note written last, however it was changed since, and a note that was gone to is written over', () => {
  const start = keyed(blank(), 'n', 'g', 'a', 'Escape')
  assert.deepEqual(written(keyed(start, 'n', 'b').score, 0), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'r:quarter',
  ])
  const viewed = keyed(start, 'Escape', 'n', 'b')
  assert.deepEqual(
    written(viewed.score, 0),
    written(keyed(start, 'n', 'b').score, 0),
  )
  const longer = keyed(start, '6', '+', 'n', 'b')
  assert.deepEqual(written(longer.score, 0), [
    'G4:quarter',
    'A#4:half',
    'B4:quarter~',
  ])
  const over = keyed(start, 'ArrowLeft', 'n', 'b')
  assert.deepEqual(written(over.score, 0), [
    'B4:quarter',
    'A4:quarter',
    'r:half',
  ])
  // A note that was deleted leaves its place to the next.
  const again = keyed(start, 'Backspace', 'n', 'b')
  assert.deepEqual(written(again.score, 0), [
    'G4:quarter',
    'B4:quarter',
    'r:half',
  ])
})

test('Ctrl+R redoes once Options has it, and is otherwise the browser’s', () => {
  const reload = press('r', { ctrl: true })
  for (const mode of ['view', 'normal', 'notes', 'measures'] as const) {
    const off = { ...at(mode), redoKey: 'own' } as const
    assert.equal(commandFor(reload, off), undefined)
    assert.equal(isShortcutElsewhere(reload, off), false)
    assert.equal(unboundNotice(reload, off), undefined)
  }
  const on = { ...at('normal'), redoKey: 'reload' } as const
  const undone = keyed(melody(), 'u')
  const redone = commandFor(reload, on)?.edit?.(undone, '')
  assert.equal(redone?.score, redo(undone).score)
  assert.notEqual(redone?.score, undone.score)
  // While viewing it changes nothing, and doesn't load the page again.
  assert.equal(isShortcutElsewhere(reload, { ...on, mode: 'view' }), true)
})

test('the status line says in Measures, on one staff or both, that a change goes to the whole measure', () => {
  const one = keyed(piano(4), 'm')
  assert.equal(
    statusOf(one, 'keys').detail,
    '1 of 4 · changes go to the whole measure',
  )
  assert.equal(
    statusOf(keyed(one, 'm'), 'keys').detail,
    '1 of 4 · both staves · changes go to the whole measure',
  )
})

test('N in a score where nothing was selected since it opened goes on after its last note', () => {
  const typed = type(toggleNotes(blank(3)), 'G', 'A', 'B', 'C', 'D')
  const opened = openScore(typed.score)
  const editor = keyed(opened, 'n', 'e')
  assert.deepEqual(written(editor.score, 0), written(typed.score, 0))
  assert.deepEqual(written(editor.score, 1), [
    'D5:quarter',
    'E5:quarter',
    'r:half',
  ])
  // One that opens where it was left was gone to nowhere either.
  const later = keyed(openedAt(opened, 1), 'n', 'e')
  assert.deepEqual(written(later.score, 1), written(editor.score, 1))
  // The first note is written over once it has been gone to.
  const gone = keyed(opened, 'Home', 'n', 'e')
  assert.equal(written(gone.score, 0)[0], 'E4:quarter')
})

// Every note of the first voice of the first staff, in order.
function notesWritten({ score }: Editor): string[] {
  return score.measures
    .flatMap((_, measure) => written(score, measure))
    .filter((event) => !event.startsWith('r:'))
}

test('whatever mode is gone to and from, the next letter leaves every note that nobody went to', () => {
  const typed = keyed(piano(2), 'n', 'c', 'd', 'e', 'f', 'g')
  const run = select(
    select(toNormal(typed), eventOf(0, 0)),
    eventOf(0, 1),
    true,
  )
  const pasted = keyed(select(copy(run), eventOf(1, 1)), 'Ctrl+V')
  const starts = { typed, pasted, opened: openScore(typed.score) }
  const ways = [
    'view',
    'normal',
    'notes',
    'typing',
    'select',
    'fingers',
    'lyrics',
    'chords',
    'measures',
  ].map(commandById)
  for (const [name, start] of Object.entries(starts)) {
    for (const first of ways) {
      for (const second of ways) {
        const gone = [first, second].reduce(
          (editor, { edit }) => edit?.(editor, '') ?? editor,
          start,
        )
        const writing = gone.mode.name === 'notes' ? gone : toggleNotes(gone)
        assert.deepEqual(
          notesWritten(type(writing, 'A')).slice(0, -1),
          notesWritten(start),
          `${name}, ${first.title}, ${second.title}`,
        )
      }
    }
  }
})

test('a finger or a word that goes on to the next note has no letter write over that note', () => {
  const start = fiveNotes()
  const fingered = keyed(start, '#', '1', 'Escape', 'n', 'a')
  assert.deepEqual(notesWritten(fingered), [
    ...notesWritten(start),
    'A5:quarter',
  ])
  // The note that was gone to before the finger is written over.
  const over = keyed(start, '#', 'Escape', 'n', 'a')
  assert.deepEqual(notesWritten(over), [
    'A4:quarter',
    ...notesWritten(start).slice(1),
  ])
})

test('Notes begins at the first rest long enough where the app went to a note itself', () => {
  const start = select(
    keyed(select(fiveNotes(), eventOf(0, 3)), 'Backspace'),
    eventOf(0, 1),
  )
  const fingered = keyed(start, '#', '1', 'Escape')
  assert.deepEqual(written(keyed(fingered, 'n', 'a').score, 0), [
    'C5:quarter',
    'D5:quarter',
    'E5:quarter',
    'A5:quarter',
  ])
  const chosen = keyed(start, 'n', '6', 'Escape', '#', '1', 'Escape', 'n', 'a')
  assert.deepEqual(written(chosen.score, 0), written(start.score, 0))
  assert.deepEqual(written(chosen.score, 1), [
    'G5:quarter',
    'A5:half',
    'r:quarter',
  ])
})

test('a letter after a measure is ticked leaves the notes of the next measure', () => {
  const read = offerComparing(setEditing(fiveNotes(), false), true)
  const ticked = keyed(startComparing(read), '=')
  const typed = keyed(ticked, 'n', 'a')
  assert.deepEqual(
    notesWritten(typed).filter((note) => !note.startsWith('A')),
    notesWritten(read),
  )
})

test('letters go over the notes after one that was gone to, and stop before one that writing comes to otherwise', () => {
  const start = keyed(fiveNotes(), 'ArrowRight', 'n', 'a', 'b')
  const over = ['C5:quarter', 'A4:quarter', 'B4:quarter', 'F5:quarter']
  assert.deepEqual(written(start.score, 0), over)
  const back = keyed(start, 'Escape', 'n', 'c')
  assert.deepEqual(written(back.score, 0), over)
  assert.equal(
    back.notice,
    'No room before the next note. Go to it to write over it.',
  )
  const gone = keyed(back, 'l', 'c')
  assert.deepEqual(written(gone.score, 0), [...over.slice(0, 3), 'C5:quarter'])
  // Nor does a long note go over it from the rest before.
  const rest = keyed(start, 'Backspace', 'Escape', 'n', '6', 'c')
  assert.deepEqual(written(rest.score, 0), [
    'C5:quarter',
    'A4:quarter',
    'r:quarter',
    'F5:quarter',
  ])
})

test('the first letter in a new score goes over a note that was put on the rest there', () => {
  const put = keyed(piano(1), 'n', 'Shift+C')
  assert.deepEqual(written(put.score, 0), ['C5:whole'])
  assert.deepEqual(written(keyed(put, 'd').score, 0), [
    'D5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('notes that another device puts ahead of the writing are left, while writing and before it goes on', () => {
  const start = keyed(piano(2), 'n', 'c', 'd')
  const theirs = keyed(start, '0', 'f').score
  const both = ['C5:quarter', 'D5:quarter', 'r:quarter', 'F5:quarter']
  assert.deepEqual(written(theirs, 0), both)
  const half = keyed(start, '6')
  for (const gone of [
    keyed(replaced(half, theirs), 'g'),
    keyed(replaced(keyed(half, 'Escape'), theirs), 'n', 'g'),
  ]) {
    assert.deepEqual(written(gone.score, 0), both)
    assert.deepEqual(written(gone.score, 1), ['G5:half', 'r:half'])
  }
  const quarter = keyed(replaced(start, theirs), 'e')
  assert.deepEqual(written(quarter.score, 0)[2], 'E5:quarter')
})

test('the key of the voice being written changes nothing, and that of another goes to where it is free', () => {
  const start = keyed(piano(1), 'n', 'c', 'd', 'e')
  assert.equal(setVoice(start, 0), start)
  const second = setVoice(select(start, eventOf(0, 1)), 1)
  const both = keyed(second, 'c', 'd')
  const back = type(
    setVoice(select(both, { ...eventOf(0, 1), voice: 1 }), 0),
    'F',
  )
  assert.deepEqual(written(back.score, 0), [
    'C5:quarter',
    'D5:quarter',
    'E5:quarter',
    'F5:quarter',
  ])
})

test('a second paste goes after the first, whatever was held on or left between', () => {
  const copied = copy(
    select(toNormal(keyed(blank(3), 'n', 'g', 'a')), eventOf(0, 0)),
  )
  const pasted = keyed(copied, 'ArrowRight', 'ArrowRight', 'Ctrl+V')
  const again = keyed(pasted, 'v', 'Escape', 'Ctrl+V')
  assert.deepEqual(written(again.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'G4:quarter',
    'G4:quarter',
  ])
})

test('A in Normal writes after the selected note, a chord or a tied one whole, and at the end of the score in a new measure', () => {
  const first = keyed(melody(), 'ArrowLeft', 'a')
  assert.deepEqual(first.mode, { name: 'notes', stacking: false })
  assert.deepEqual(first.cursor, { ...first.cursor, measure: 0, tick: 6720 })
  assert.deepEqual(written(keyed(first, 'c').score, 0), [
    'G4:quarter',
    'C5:quarter',
    'A4:quarter',
    'B4:quarter',
  ])
  const long = keyed(blank(), 'n', '7', '.', 'g', 'Escape', 'a', '5', 'c')
  assert.deepEqual(written(long.score, 1), [
    'G4:half',
    'C5:quarter',
    'r:quarter',
  ])
  const last = keyed(blank(1), 'n', '7', 'g', 'Escape', 'a', 'a')
  assert.deepEqual(written(last.score, 0), ['G4:whole'])
  assert.deepEqual(written(last.score, 1), ['A4:whole'])
})

test('after A every letter goes in before the next note, whatever mode was gone to between, until the measure is full', () => {
  const start = keyed(melody(), 'ArrowLeft', 'a', '4', 'c')
  const twice = keyed(start, 'Escape', 'm', 'Escape', 'n', 'd')
  assert.deepEqual(written(twice.score, 0), [
    'G4:quarter',
    'C5:eighth',
    'D5:eighth',
    'A4:quarter',
    'B4:quarter',
  ])
  const full = keyed(twice, 'e')
  assert.equal(full.score, twice.score)
  assert.equal(
    full.notice,
    'No room before the next note. Go to it to write over it.',
  )
  // A note that is gone to is written over again.
  assert.deepEqual(written(keyed(full, 'l', 'e').score, 0), [
    'G4:quarter',
    'C5:eighth',
    'D5:eighth',
    'E4:eighth',
    'r:eighth',
    'B4:quarter',
  ])
})

test('A before a rest writes over it, and moves the notes after it on only where it is too short', () => {
  const rest = keyed(melody(), 'Backspace', 'ArrowLeft', 'a')
  assert.deepEqual(written(keyed(rest, 'c').score, 0), [
    'G4:quarter',
    'C5:quarter',
    'B4:quarter',
    'r:quarter',
  ])
  assert.deepEqual(written(keyed(rest, '6', 'c').score, 0), [
    'G4:quarter',
    'r:quarter',
    'B4:quarter',
    'r:quarter',
  ])
})

test('Escape from Notes keeps what was written', () => {
  const editor = keyed(blank(), 'n', 'g', 'a', 'Escape')
  assert.equal(editor.mode.name, 'normal')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
})

test('the next letter is near the note that was gone to by any key, and near the last one again on a rest', () => {
  const climbed = ['n', 'c', 'e', 'g', 'c', 'e', 'g']
  const back = Array.from({ length: 6 }, () => 'h')
  const start = keyed(piano(2), ...climbed, ...back)
  assert.equal(written(keyed(start, 'd').score, 0)[0], 'D5:quarter')
  const left = keyed(piano(2), ...climbed, 'Escape', ...back, 'n', 'd')
  assert.equal(written(left.score, 0)[0], 'D5:quarter')
  const onRest = keyed(piano(2), 'n', 'c', 'e', 'g', 'l', 'a')
  assert.equal(written(onRest.score, 0)[3], 'A5:quarter')
})

test('Undo, Redo, and Backspace while writing have the next letter near the note before it', () => {
  const start = keyed(piano(2), 'n', 'c', 'g')
  assert.equal(written(keyed(start, 'u', 'e').score, 0)[1], 'E5:quarter')
  const redone = keyed(start, 'u', 'Shift+U', 'e')
  assert.equal(written(redone.score, 0)[2], 'E4:quarter')
  const deleted = keyed(start, 'Backspace', 'e')
  assert.equal(written(deleted.score, 0)[1], 'E5:quarter')
})

test('the letter after a paste is near what was pasted', () => {
  const copied = copy(keyed(piano(2), 'n', 'c', 'Escape'))
  const high = keyed(copied, 'n', 'g', 'c', 'e', 'Ctrl+V', 'd')
  assert.deepEqual(written(high.score, 1), [
    'C5:quarter',
    'D5:quarter',
    'r:half',
  ])
})

test('a length that was chosen stays through other modes until a note has it, and one that was not is the last note’s', () => {
  const chosen = keyed(
    piano(2),
    'n',
    'c',
    'd',
    '6',
    'Escape',
    'm',
    'Escape',
    'n',
    'e',
  )
  assert.deepEqual(written(chosen.score, 0), [
    'C5:quarter',
    'D5:quarter',
    'E5:half',
  ])
  const used = keyed(chosen, 'Escape', 'h', 'n', 'f')
  assert.equal(written(used.score, 0)[1], 'F5:quarter')
})

test('U undoes and Shift+U redoes in Normal and in Notes, and neither while viewing', () => {
  const typed = keyed(blank(), 'n', 'g', 'a')
  const undone = keyed(typed, 'u')
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(keyed(undone, 'Shift+U').score, typed.score)
  const normal = keyed(typed, 'Escape', 'u')
  assert.equal(normal.score, undone.score)
  assert.equal(keyed(normal, 'Shift+U').score, typed.score)
  const viewing = keyed(typed, 'z', 'u')
  assert.equal(viewing.score, typed.score)
  assert.equal(viewing.notice, 'Viewing. E to edit.')
})

test('Shift+U redoes in every mode that U undoes in, as often as it repeats while held', () => {
  const typed = keyed(blank(), 'n', 'g', 'a', 'b')
  for (const mode of ['normal', 'notes', 'fingers', 'measures'] as const) {
    const undo = commandFor(press('u'), at(mode))
    const redo = commandFor(press('Shift+U'), at(mode))
    assert.equal(undo?.title, 'Undo', mode)
    assert.equal(redo?.title, 'Redo', mode)
    assert.equal(redo?.once, undo?.once, mode)
  }
  const undone = keyed(typed, 'u', 'u', 'u')
  const redone = keyed(undone, 'Shift+U', 'Shift+U', 'Shift+U')
  assert.equal(redone.score, typed.score)
})

test('in a lyric or chord box U and Shift+U are letters, not undo and redo', () => {
  for (const mode of ['lyrics', 'chords'] as const) {
    assert.equal(commandFor(press('u'), at(mode)), undefined)
    assert.equal(commandFor(press('Shift+U'), at(mode)), undefined)
  }
})

test('no key runs two commands in one mode', () => {
  for (const mode of MODES) {
    for (const instrument of INSTRUMENTS) {
      const offered = COMMANDS.filter((command) =>
        isOffered(asTool(command), at(mode, instrument)),
      )
      // A mode's own command has a key before a command of every mode,
      // so a key is once among the one and once among the other.
      for (const own of [true, false]) {
        const keys = offered
          .filter((command) => isOwn(command) === own)
          .flatMap(keysOf)
        const twice = keys.filter((key, index) => keys.indexOf(key) !== index)
        assert.deepEqual(twice, [], `in ${mode} mode on a ${instrument} staff`)
      }
    }
  }
})

test("a mode's own key is the one that runs there", () => {
  const titleIn = (mode: ModeName, key: string) =>
    commandFor(press(key), at(mode))?.title
  // Backspace deletes a note, and in a text box it is the box's.
  assert.equal(titleIn('normal', 'Backspace'), 'Delete')
  assert.equal(titleIn('lyrics', 'Backspace'), 'Empty box: note before')
  // A box has the keyboard for its text: a key of every mode is no
  // command there.
  assert.equal(titleIn('normal', 'h'), 'Previous note')
  assert.equal(titleIn('lyrics', 'h'), undefined)
})

test('while reading, the keys a page-turning pedal sends turn the page', () => {
  const titleAt = (where: Where, key: string) =>
    commandFor(press(key), where)?.title
  const reading: Where = { ...at('view'), isReading: true }
  for (const key of ['PageDown', 'ArrowRight', 'ArrowDown']) {
    assert.equal(titleAt(reading, key), 'Next screen', key)
  }
  for (const key of ['PageUp', 'ArrowLeft', 'ArrowUp']) {
    assert.equal(titleAt(reading, key), 'Previous screen', key)
  }
  // A pedal knows nothing of how Options has the arrows read.
  const asLetters: Where = { ...reading, arrows: 'letters' }
  assert.equal(titleAt(asLetters, 'ArrowRight'), 'Next screen')
  assert.equal(titleAt(reading, 'Escape'), 'Bars, then back to the list')
  // With the bars in sight the arrows are the editor's own, and the page
  // keys, which were nobody's, turn in every mode.
  assert.equal(titleAt(at('view'), 'ArrowRight'), 'Next note')
  assert.equal(titleAt(at('view'), 'ArrowDown'), undefined)
  assert.equal(titleAt(at('view'), 'Escape'), 'Back a step')
  assert.equal(titleAt(at('view'), 'PageDown'), 'Next screen')
  assert.equal(titleAt(at('normal'), 'PageUp'), 'Previous screen')
})

test('while reading, no key but E changes, selects, or goes to a mode, and one that would says how to edit', () => {
  const reading = setReading(openScore(odeToJoy()), true)
  const keys = new Set(COMMANDS.flatMap(keysOf))
  keys.delete('E')
  for (const key of keys) {
    const { score, selection, mode } = keyed(reading, key)
    assert.equal(score, reading.score, key)
    assert.equal(selection, reading.selection, key)
    assert.equal(mode, reading.mode, key)
  }
  for (const key of ['n', '#', 'w', 'q', 'm', 'h', ']', 'z']) {
    assert.equal(keyed(reading, key).notice, 'Viewing. E to edit.', key)
  }
  assert.deepEqual(keyed(reading, 'e').mode, { name: 'normal' })
})

test('a key that works only once it is switched on is listed with the switch it needs', () => {
  const switched = COMMANDS.filter(({ redoKey }) => redoKey === 'reload')
  assert.deepEqual(
    switched.map(({ key, title }) => [key, title.includes('on in Options')]),
    [['Ctrl+R', true]],
  )
})

test("a mode's keys are listed with its own first, each key once", () => {
  assert.deepEqual(
    keysIn(at('lyrics')).map(({ command, keys }) => [
      keys.join(),
      command.title,
    ]),
    [
      [' ', 'Keep word, next note'],
      ['Tab', 'Keep words, next note'],
      ['-', 'Carry word on with a hyphen'],
      ['Shift+ ', 'Space, same note'],
      ['ArrowDown', 'Next verse'],
      ['ArrowUp', 'Previous verse'],
      ['Alt+ArrowRight', 'Words one note later'],
      ['Alt+ArrowLeft', 'Words one note earlier'],
      ['Shift+Enter', 'Keep word, words as text'],
      ['Shift+Tab', 'Keep text, note before'],
      ['Backspace', 'Empty box: note before'],
      ['Escape,Enter', 'Keep text, back to Edit'],
    ],
  )
  // Under a note with several words a space and a hyphen are typed as text.
  const several = { ...at('lyrics'), hasSeveralWords: true }
  assert.deepEqual(
    keysIn(several)
      .slice(0, 2)
      .map(({ keys }) => keys.join()),
    ['Tab', 'Shift+ '],
  )
  assert.equal(hintsAt(several)[0], 'Tab the next note')
  const notes = keysIn(at('notes')).map(({ keys }) => keys.join())
  assert.deepEqual(notes.slice(0, 9), [
    'A',
    'B',
    'C',
    'D',
    'E',
    'F',
    'G',
    'O',
    '0',
  ])
  assert.deepEqual(
    notes.filter((keys, index) => notes.indexOf(keys) !== index),
    [],
  )
})

test('Space with Shift puts a space in a note’s words, and is Space anywhere else', () => {
  const held = press(' ', { shift: true })
  assert.equal(commandFor(held, at('lyrics'))?.title, 'Space, same note')
  assert.equal(commandFor(held, at('chords'))?.title, 'Empty box: next note')
  for (const mode of ['view', 'normal', 'notes'] as const) {
    assert.equal(commandFor(held, at(mode))?.title, 'Play or pause', mode)
  }
})

// The key hints where the editor is, each as its keys and what they do.
function hintsAt(where: Where): string[] {
  return hintsIn(where).map(({ keys, does }) => `${keys} ${does}`)
}

test('the key hints are a mode’s first three, made from the same commands as the keys, and the key of Help', () => {
  assert.deepEqual(hintsAt(at('view')), [
    'E edits',
    'R full screen',
    'N writes notes',
    '? help',
  ])
  // In Normal the ways into the other modes come first.
  assert.deepEqual(hintsAt(at('normal')), [
    'N writes notes',
    '# fingers',
    'W words',
    '? help',
  ])
  assert.deepEqual(hintsAt(at('notes')), [
    'A to G a note',
    'O a chord',
    '0 a rest',
    '? help',
  ])
})

test('a key is shown by one name everywhere, with the Command key for Ctrl on a Mac', () => {
  assert.deepEqual(
    [' ', 'Escape', 'Shift+ArrowLeft', 'Ctrl+Alt+ArrowUp', '+'].map((key) =>
      keyName(key, 'Ctrl'),
    ),
    ['Space', 'Esc', 'Shift+←', 'Ctrl+Alt+↑', '+'],
  )
  const platform = mock.getter(navigator, 'platform', () => 'MacIntel')
  assert.equal(keyName('Ctrl+Backspace'), '⌘+⌫')
  platform.mock.restore()
})

test("the README's key tables are the keys the editor reads, and no others", async () => {
  const readme = await readFile(README, 'utf8')
  assert.equal(
    readme,
    withKeys(readme),
    'Run `node tools/readme-keys.ts` to write the tables anew.',
  )
})

test('a key that runs nothing in a mode says so, and where it does', () => {
  const told = (mode: ModeName, key: string) =>
    unboundNotice(press(key), at(mode))
  assert.equal(told('normal', 'g'), 'Not in Edit: G is “Note G” in Notes.')
  assert.equal(told('normal', '&'), '& does nothing in Edit.')
  assert.equal(told('view', 'Backspace'), 'Viewing. E to edit.')
  assert.equal(told('view', '&'), '& does nothing in View.')
  // A key that types nothing is the browser's own.
  assert.equal(told('normal', 'F5'), undefined)
  assert.equal(told('normal', 'Shift'), undefined)
  // Tab goes from button to button, though it is a key of the text boxes.
  for (const mode of ['view', 'normal', 'notes', 'fingers'] as const) {
    assert.equal(told(mode, 'Tab'), undefined)
    assert.equal(
      unboundNotice(press('Tab', { shift: true }), at(mode)),
      undefined,
    )
  }
})

test('a triplet goes in as a group whose rests the next letters fill', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = type(editor, 'G')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
  editor = type(editor, 'A', 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'A4:eighth3',
    'B4:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key in Notes types the same note again, tied', () => {
  let editor = type(setBase(toggleNotes(blank()), 'half'), 'G')
  editor = tie(editor)
  assert.deepEqual(written(editor.score, 0), ['G4:half~', 'G4:half'])
})

test('backspace in Notes takes back the note before the cursor', () => {
  let editor = type(toggleNotes(blank()), 'G', 'A')
  editor = remove(editor)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(editor.cursor.tick, 6720)
  editor = type(editor, 'B')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'B4:quarter',
    'r:half',
  ])
})

test('undo and redo step through every change, selection included', () => {
  const typed = type(toggleNotes(blank()), 'G', 'A')
  const undone = undo(typed)
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(undone.cursor.tick, 6720)
  const redone = redo(undone)
  assert.deepEqual(written(redone.score, 0), written(typed.score, 0))
  assert.deepEqual(written(undo(undo(typed)).score, 0), ['r:whole'])
})

test('a score as another device left it is edited where the one before it was, or at the nearest place it has, and nothing before it is undone', () => {
  const editor = type(toggleNotes(blank(3)), 'G', 'A', 'B', 'C', 'D')
  const longer = type(editor, 'E', 'F').score
  const there = replaced(editor, longer)
  assert.equal(there.mode.name, 'notes')
  assert.deepEqual(there.selection?.head, eventOf(1, 2))
  // The notes that came with it are gone on after.
  assert.deepEqual(written(type(there, 'G').score, 1), [
    'D5:quarter',
    'E5:quarter',
    'F#5:quarter',
    'G5:quarter',
  ])
  assert.equal(undo(there).notice, 'Nothing to undo.')
  assert.equal(undo(there).score, longer)

  // Its only measure has a note and rests where the cursor was not.
  const shorter = type(toggleNotes(blank(1)), 'C').score
  const nearest = replaced(editor, shorter)
  assert.deepEqual(nearest.selection?.head, eventOf(0, 0))
  assert.deepEqual(nearest.cursor, {
    part: 0,
    staff: 0,
    measure: 0,
    voice: 0,
    tick: 6720,
  })
  assert.deepEqual(written(type(nearest, 'D').score, 0), [
    'C5:quarter',
    'D5:quarter',
    'r:half',
  ])
})

test('a second paste follows the first in Normal, Notes, and Measures, over the end of the score too', () => {
  const two = keyed(blank(3), 'n', 'g', 'a', 'Escape', 'Shift+ArrowLeft')
  const copied = keyed(two, 'Ctrl+C', 'ArrowRight', 'ArrowRight')
  const twice = keyed(copied, 'Ctrl+V', 'Ctrl+V')
  assert.deepEqual(written(twice.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'G4:quarter',
    'A4:quarter',
  ])
  assert.deepEqual(written(twice.score, 1), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
  const inNotes = keyed(copied, 'n', 'Ctrl+V', 'Ctrl+V')
  assert.deepEqual(written(inNotes.score, 0), written(twice.score, 0))
  assert.deepEqual(written(inNotes.score, 1), written(twice.score, 1))
  // A letter goes on after what was pasted.
  assert.equal(written(keyed(twice, 'n', 'b').score, 1)[2], 'B4:quarter')
  const measure = keyed(blank(2), 'n', '6', 'g', 'a', 'Escape', 'm', 'Ctrl+C')
  const thrice = keyed(measure, ']', 'Ctrl+V', 'Ctrl+V', 'Ctrl+V')
  assert.equal(thrice.score.measures.length, 4)
  for (const index of [0, 1, 2, 3]) {
    assert.deepEqual(written(thrice.score, index), ['G4:half', 'A4:half'])
  }
})

test('measures copied on both staves are pasted in Notes one after another too, over the end of the score', () => {
  const both = keyed(ode(), 'm', 'm', 'Ctrl+C', 'Escape')
  const twice = keyed(both, 'End', 'n', 'Ctrl+V', 'Ctrl+V')
  assert.equal(twice.score.measures.length, 17)
  assert.deepEqual(stavesAt(twice, 15), stavesAt(ode(), 1))
  assert.deepEqual(stavesAt(twice, 16), stavesAt(ode(), 1))
})

test('a copied run of notes is pasted over what is at the selection', () => {
  let editor = toggleNotes(type(toggleNotes(blank()), 'G', 'A', 'B'))
  editor = select(select(editor, eventOf(0, 0)), eventOf(0, 2), true)
  editor = paste(select(copy(editor), eventOf(0, 3)))
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'G4:quarter',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'A4:quarter',
    'B4:quarter',
    'r:half',
  ])
})

test('transposing with one note selected moves the whole score and its key', () => {
  const editor = transpose(toggleNotes(type(toggleNotes(blank()), 'G', 'B')), 2)
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'C#5:quarter',
    'r:half',
  ])
  assert.equal(editor.score.measures[0]?.key.fifths, 3)
})

test('transposing a run of notes moves only that run', () => {
  let editor = toggleNotes(type(toggleNotes(blank()), 'G', 'A', 'B'))
  editor = move(select(editor, eventOf(0, 1)), 'right', true)
  editor = transpose(editor, 12)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A5:quarter',
    'B5:quarter',
    'r:quarter',
  ])
  assert.equal(editor.score.measures[0]?.key.fifths, 1)
})

test('a dot goes on the selected note itself, whatever length is chosen', () => {
  let editor = type(setBase(toggleNotes(blank()), 'half'), 'G')
  editor = toggleNotes(setBase(editor, 'eighth'))
  editor = toggleDot(select(editor, eventOf(0, 0)))
  assert.deepEqual(written(editor.score, 0), ['G4:half.', 'r:quarter'])
})

test('a plain length typed inside a triplet becomes a note of the triplet', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = type(toggleTriplet(editor), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'A4:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('a length too long for the triplet under the cursor changes nothing', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = type(editor, 'G')
  const before = editor.score
  editor = type(setBase(editor, 'half'), 'A')
  assert.equal(editor.score, before)
})

test('the second voice is entered beside the first, from the same beat', () => {
  let editor = type(setBase(toggleNotes(blank()), 'half'), 'G', 'A')
  editor = setVoice(select(editor, eventOf(0, 1)), 1)
  editor = type(setBase(editor, 'half'), 'E')
  const second = editor.score.parts[0]?.staves[0]?.measures[0]?.voices[1]
  assert.deepEqual(
    second?.events.map((event) => [
      event.notes.map((n) => n.step + n.octave).join(),
      event.duration.base,
    ]),
    [
      ['', 'half'],
      ['E4', 'half'],
    ],
  )
  assert.deepEqual(written(editor.score, 0), ['G4:half', 'A4:half'])
})

test('measures are listed by their numbers, those in a row as a span', () => {
  const numbers = [0, 1, 2, 3, 4, 5]
  assert.equal(measureList([4], numbers), 'measure 4')
  assert.equal(
    measureList([0, 1, 3, 4, 5], numbers),
    'measures 0 to 1 and 3 to 5',
  )
  assert.equal(measureList([0], numbers), 'the pickup measure')
})

// A score of three measures. In the first and the last a second voice has the
// notes and the first only rests.
function untidy(): Editor {
  const lower = (editor: Editor, measure: number, ...steps: Step[]) => {
    const at = select(toNormal(editor), eventOf(measure, 0))
    return type(setBase(setVoice(toggleNotes(at), 1), 'half'), ...steps)
  }
  return toNormal(lower(lower(blank(3), 0, 'G', 'A'), 2, 'C', 'E'))
}

function voicesOf(editor: Editor): (number | undefined)[] {
  const measures = editor.score.parts[0]?.staves[0]?.measures ?? []
  return measures.map(({ voices }) => voices.length)
}

test('Shift+M over the score is one step, says what it did, and keeps the notes selected', () => {
  const editor = untidy()
  assert.deepEqual(voicesOf(editor), [2, 1, 2])
  assert.equal(editor.selection?.head.voice, 1)
  const tidy = keyed(editor, 'Ctrl+A', 'Shift+M')
  assert.deepEqual(voicesOf(tidy), [1, 1, 1])
  assert.deepEqual(written(tidy.score, 0), ['G4:half', 'A4:half'])
  assert.equal(tidy.notice, 'One voice now in measures 1 and 3.')
  assert.equal(undo(tidy).score, editor.score)
  const again = keyed(tidy, 'Shift+M')
  assert.equal(again.score, tidy.score)
  assert.equal(again.notice, 'The staff has one voice here already.')
  const one = keyed(editor, 'Shift+M')
  assert.deepEqual(voicesOf(one), [2, 1, 1])
  assert.deepEqual(one.selection?.head, eventOf(2, 1))
})

test('Shift+M on a selected measure leaves the others', () => {
  const start = select(untidy(), eventOf(0, 0))
  assert.deepEqual(voicesOf(keyed(start, 'm', 'Shift+M')), [1, 1, 2])
})

test('Shift+M names the measures that keep two voices with the reason of each', () => {
  const held = hold(select(untidy(), eventOf(0, 0)))
  const why = 'Measure 1 keeps two voices: a rest’s mark needs its voice.'
  const some = keyed(held, 'Ctrl+A', 'Shift+M')
  assert.deepEqual(voicesOf(some), [2, 1, 1])
  assert.equal(some.notice, `One voice now in measure 3. ${why}`)
  const none = keyed(select(held, eventOf(0, 0)), 'm', 'Shift+M')
  assert.equal(none.score, held.score)
  assert.equal(none.notice, why)
})

test('a note cut by a barline moves whole, and stays tied', () => {
  let editor = type(toggleNotes(blank()), 'G', 'G', 'G')
  editor = type(setBase(editor, 'half'), 'A')
  editor = pitchSteps(editor, 1)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'G4:quarter',
    'G4:quarter',
    'B4:quarter~',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'B4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key writes after the selected note, not over it', () => {
  let editor = type(setBase(toggleNotes(blank()), 'half'), 'G')
  editor = move(editor, 'left')
  editor = tie(setBase(editor, 'quarter'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:half~',
    'G4:quarter',
    'r:quarter',
  ])
})

test('what stood where a note is typed, pasted, or made longer stays, and what finds no place is said', () => {
  const first = setChordSymbol(
    setDynamic(blank().score, eventOf(0, 0), 'p'),
    eventOf(0, 0),
    'G',
  )
  const named = (chordSymbol: string): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [],
    chordSymbol,
  })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const lead = writeEvents(first, { ...start, tick: 13440 }, [
    named('C'),
    named('D7'),
  ]).score
  const names = ({ score }: Editor) =>
    voiceAt(score, start).events.map(({ chordSymbol }) => chordSymbol)
  const typed = type(toggleNotes(normalOn(lead)), 'G', 'A', 'B')
  assert.deepEqual(names(typed), ['G', undefined, 'C', 'D7'])
  assert.equal(eventAt(typed.score, eventOf(0, 0)).dynamic, 'p')
  assert.equal(typed.notice, undefined)
  // Over the last two beats, where both chords have names.
  const long = 'Replaced 1 chord symbol.'
  const made = setBase(select(toNormal(typed), eventOf(0, 2)), 'half')
  assert.deepEqual([names(made), made.notice], [['G', undefined, 'C'], long])
  const copied = copy(select(made, eventOf(0, 2)))
  const over = { ...copied, score: lead, selection: undefined }
  const pasted = paste(select(over, eventOf(0, 1)))
  assert.deepEqual([names(pasted), pasted.notice], [['G', 'C'], long])
})

test('paste in Notes writes at the cursor', () => {
  let editor = type(toggleNotes(blank()), 'G', 'A')
  editor = copy(select(toggleNotes(editor), eventOf(0, 0)))
  editor = paste({
    ...toggleNotes(editor),
    cursor: { ...editor.cursor, tick: 13440 },
  })
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'G4:quarter',
    'r:quarter',
  ])
})

test('a note typed after selecting another staff starts near its middle', () => {
  const piano = normalOn(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 1,
    }),
  )
  let editor = pitchOctave(type(toggleNotes(piano), 'C'), 1)
  editor = select(editor, { part: 0, staff: 1, measure: 0, voice: 0, event: 0 })
  editor = type(editor, 'C')
  const bass = editor.score.parts[0]?.staves[1]?.measures[0]?.voices[0]
  assert.deepEqual(bass?.events[0]?.notes, [{ step: 'C', alter: 0, octave: 3 }])
})

test('sharpening the selected note keeps its place on the staff', () => {
  const editor = pitchAlter(type(toggleNotes(blank()), 'G'), 1)
  assert.deepEqual(written(editor.score, 0), [
    'G#4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('the slur key joins the first and last notes of the selection', () => {
  let editor = toggleNotes(type(toggleNotes(blank()), 'G', 'A', 'B'))
  editor = slur(select(select(editor, eventOf(0, 0)), eventOf(0, 2), true))
  assert.equal(eventAt(editor.score, eventOf(0, 0)).slurStart, true)
  assert.equal(eventAt(editor.score, eventOf(0, 2)).slurEnd, true)
})

// A mark for each event of the first voice: a letter for a note or 'r', with
// '(' where a slur starts and ')' where one ends.
function slursIn(editor: Editor): string {
  return [0, 1]
    .flatMap((measure) => {
      const place = { part: 0, staff: 0, measure, voice: 0 }
      return voiceAt(editor.score, place).events.map(
        ({ notes, slurStart, slurEnd }) =>
          (notes[0]?.step ?? 'r') +
          (slurEnd ? ')' : '') +
          (slurStart ? '(' : ''),
      )
    })
    .join(' ')
}

test('the slur key on notes under a slur takes it off or draws one in its place', () => {
  const plain = keyed(blank(), 'n', 'g', 'a', 'b', 'c', 'd', 'Escape')
  const run = (from: Editor, first: EventRef, last: EventRef) =>
    keyed(select(select(from, first), last, true), 's')
  const slurred = run(plain, eventOf(0, 0), eventOf(0, 2))
  assert.equal(slursIn(slurred), 'G( A B) C D r r')
  for (const event of [0, 1, 2]) {
    const off = keyed(select(slurred, eventOf(0, event)), 's')
    assert.equal(slursIn(off), 'G A B C D r r')
  }
  const past = run(slurred, eventOf(0, 1), eventOf(0, 3))
  assert.equal(slursIn(past), 'G A( B C) D r r')
  const inside = run(slurred, eventOf(0, 0), eventOf(0, 1))
  assert.equal(slursIn(inside), 'G( A) B C D r r')
  const next = run(slurred, eventOf(0, 2), eventOf(1, 0))
  assert.equal(slursIn(next), 'G( A B)( C D) r r')
  // Where two slurs meet, a note loses the one that starts on it.
  const met = keyed(select(next, eventOf(0, 2)), 's')
  assert.equal(slursIn(met), 'G( A B) C D r r')
  assert.equal(
    slursIn(run(next, eventOf(0, 0), eventOf(1, 0))),
    'G( A B C D) r r',
  )
})

test('whatever is selected when the slur key is pressed, every slur has two ends', () => {
  const places = [0, 1, 2, 3].map((event) => eventOf(0, event))
  places.push(...[0, 1, 2].map((event) => eventOf(1, event)))
  const pairs = places.flatMap((first, index) =>
    places.slice(index).map((last) => [first, last] as const),
  )
  const slurred = (editor: Editor, [first, last]: (typeof pairs)[number]) => {
    const pressed = keyed(select(select(editor, first), last, true), 's')
    const marks = slursIn(pressed).replaceAll(/[^()]/g, '')
    assert.match(marks, /^(\(\))*$/, slursIn(editor))
    return pressed
  }
  // Every two selections one after the other, and a third after each.
  const plain = keyed(blank(), 'n', 'g', 'a', 'b', 'c', 'd', 'Escape')
  for (const one of pairs) {
    const first = slurred(plain, one)
    for (const two of pairs) {
      const second = slurred(first, two)
      for (const three of pairs) slurred(second, three)
    }
  }
})

test('the tie key on either of two tied notes takes the tie off', () => {
  const plain = keyed(blank(), 'n', 'g', 'g', 'a', 'Escape')
  const tied = keyed(select(plain, eventOf(0, 0)), 't')
  assert.equal(written(tied.score, 0)[0], 'G4:quarter~')
  for (const event of [0, 1]) {
    const off = keyed(select(tied, eventOf(0, event)), 't')
    assert.equal(off.notice, undefined)
    assert.deepEqual(written(off.score, 0), written(plain.score, 0))
  }
  // Three in a row are tied from left to right, and lose one tie at a time.
  const three = keyed(blank(), 'n', 'g', 'g', 'g', 'Escape')
  const both = keyed(
    keyed(select(three, eventOf(0, 0)), 't'),
    ...['ArrowRight', 't'],
  )
  assert.deepEqual(written(both.score, 0).slice(0, 3), [
    'G4:quarter~',
    'G4:quarter~',
    'G4:quarter',
  ])
  const last = keyed(select(both, eventOf(0, 2)), 't')
  assert.deepEqual(written(last.score, 0).slice(0, 3), [
    'G4:quarter~',
    'G4:quarter',
    'G4:quarter',
  ])
})

test('a slur or a tie with no note to go to is refused in words', () => {
  // G, A, and a rest.
  const editor = keyed(blank(), 'n', 'g', 'a', 'Escape')
  const refusals = [
    [select(editor, eventOf(0, 1)), 's', 'A slur needs a note after this one.'],
    [select(editor, eventOf(0, 2)), 's', 'A rest has no slur.'],
    [
      select(select(editor, eventOf(0, 1)), eventOf(0, 2), true),
      's',
      'A slur here needs two notes in one voice.',
    ],
    [
      select(editor, eventOf(0, 0)),
      't',
      'A tie joins two notes of the same pitch.',
    ],
    [
      keyed(select(editor, eventOf(0, 2)), 'n'),
      't',
      'A tie joins two notes of the same pitch.',
    ],
  ] as const
  for (const [at, key, notice] of refusals) {
    const refused = keyed(at, key)
    assert.equal(refused.notice, notice)
    assert.equal(refused.score, editor.score)
  }
})

test('a slur over a run that ends in rests ends on its last note', () => {
  const editor = keyed(blank(), 'n', 'g', 'a', 'Escape')
  const run = select(select(editor, eventOf(0, 0)), eventOf(0, 2), true)
  const slurred = keyed(run, 's')
  assert.equal(eventAt(slurred.score, eventOf(0, 1)).slurEnd, true)
  assert.equal(eventAt(slurred.score, eventOf(0, 2)).slurEnd, undefined)
})

test('cut leaves rests behind and keeps the notes for pasting', () => {
  let editor = toggleNotes(type(toggleNotes(blank()), 'G', 'A'))
  editor = cut(select(select(editor, eventOf(0, 0)), eventOf(0, 1), true))
  assert.deepEqual(written(editor.score, 0), [
    'r:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = paste(select(editor, eventOf(1, 0)))
  assert.deepEqual(written(editor.score, 1), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
})

test('a measure is added after the selected one, and removed again', () => {
  let editor = toggleNotes(type(toggleNotes(blank()), 'G'))
  editor = addMeasure(editor, 'after')
  assert.equal(editor.score.measures.length, 3)
  assert.deepEqual(written(editor.score, 1), ['r:whole'])
  editor = removeMeasures(select(editor, eventOf(1, 0)))
  assert.equal(editor.score.measures.length, 2)
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.deepEqual(editor.selection?.head, eventOf(1, 0))
})

test('a chord from the chord panel goes in at the selected note', () => {
  const editor = insertNotes(
    select(blank(), eventOf(0, 0)),
    [
      { step: 'G', alter: 0, octave: 4 },
      { step: 'B', alter: 0, octave: 4 },
      { step: 'D', alter: 0, octave: 5 },
    ],
    'recorder',
  )
  assert.deepEqual(written(editor.score, 0), [
    'G4+B4+D5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a selected note that an edit removes leaves the selection on a real one', () => {
  const waltz = normalOn(
    newScore({
      id: 'test',
      title: 'Test',
      instrument: 'recorder',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 3, beatType: 4 },
      measures: 1,
    }),
  )
  const onSecondRest = select(waltz, eventOf(0, 1))
  const editor = apply(onSecondRest, (score) =>
    setTime(score, 0, { beats: 4, beatType: 4 }),
  )
  assert.deepEqual(written(editor.score, 0), ['r:whole'])
  assert.deepEqual(editor.selection?.head, eventOf(0, 0))
})

test('a key press the score refuses says why, and the next change clears it', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = type(setBase(editor, 'half'), 'A')
  assert.equal(editor.notice, 'That length doesn’t fit here.')
  editor = type(setBase(editor, 'eighth'), 'A')
  assert.equal(editor.notice, undefined)
})

test('a plain note as long as a triplet, typed on its first note, replaces it', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = type(editor, 'G')
  editor = select(editor, eventOf(0, 0))
  editor = type(setBase(editor, 'quarter'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a length key on a selected triplet note keeps it in its triplet', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = toggleNotes(type(editor, 'G'))
  editor = setBase(select(editor, eventOf(0, 1)), 'quarter')
  assert.deepEqual(written(editor.score, 0), [
    'G4:eighth3',
    'r:quarter3',
    'r:quarter',
    'r:half',
  ])
})

test('one copied triplet note is pasted as a whole triplet', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = copy(select(toggleNotes(type(editor, 'G')), eventOf(0, 0)))
  editor = paste(select(editor, eventOf(1, 0)))
  assert.deepEqual(written(editor.score, 1), [
    'G4:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('the tie key on a note cut by a barline ties its last piece onward', () => {
  let editor = type(toggleNotes(blank()), 'G', 'G', 'G')
  editor = type(setBase(editor, 'half'), 'A')
  editor = tie(setBase(editor, 'quarter'))
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'G4:quarter',
    'G4:quarter',
    'A4:quarter~',
  ])
  assert.deepEqual(written(editor.score, 1), [
    'A4:quarter~',
    'A4:quarter',
    'r:half',
  ])
})

test('backspace in an empty second voice does nothing', () => {
  const editor = setVoice(toggleNotes(blank()), 1)
  assert.equal(remove(editor).score, editor.score)
})

test('a score with notes opens for viewing, and viewing changes nothing', () => {
  const written = type(toggleNotes(blank()), 'G')
  const viewing = openScore(written.score)
  assert.equal(viewing.mode.name, 'view')
  const pressed = pitchSteps(viewing, 1)
  assert.equal(pressed.score, viewing.score)
  assert.equal(pressed.notice, 'Viewing. E to edit.')
})

test('a score with no notes opens in Notes, where the first letter is its first note', () => {
  const editor = openScore(sopranoScore(1))
  assert.equal(editor.mode.name, 'notes')
  assert.deepEqual(written(keyed(editor, 'g').score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('editing is turned on and off again, and the selection stays', () => {
  const viewing = openScore(type(toggleNotes(blank()), 'G').score)
  const editing = setEditing(viewing, true)
  assert.equal(editing.mode.name, 'normal')
  assert.deepEqual(editing.selection, viewing.selection)
  const moved = pitchSteps(editing, 1)
  assert.notEqual(moved.score, editing.score)
  assert.equal(setEditing(moved, false).mode.name, 'view')
})

test('reading is a way of viewing, which editing ends', () => {
  const viewing = openScore(type(toggleNotes(blank()), 'G').score)
  const reading = setReading(viewing, true)
  assert.deepEqual(reading.mode, { name: 'view', reading: true })
  assert.deepEqual(setReading(reading, false).mode, { name: 'view' })
  assert.deepEqual(keyed(reading, 'e').mode, { name: 'normal' })
  // While editing, R is no way to read: it is another mode's key.
  const editing = setEditing(viewing, true)
  assert.equal(setReading(editing, true), editing)
  assert.deepEqual(keyed(editing, 'r').mode, { name: 'normal' })
})

test('a part changed to an alto in Notes takes the next note beside the moved one', () => {
  let editor = type(openScore(sopranoScore(1)), 'G')
  assert.deepEqual(written(editor.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
  editor = type(changeRecorderSize(editor, 'alto'), 'A')
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'A4:quarter',
    'r:half',
  ])
  assert.deepEqual(written(undo(undo(editor)).score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a fingering system chosen while viewing moves no note and keeps undo whole', () => {
  let editor = type(openScore(sopranoScore(1)), 'G')
  editor = changeRecorderSize(editor, 'alto')
  editor = showRecorderSystem(setEditing(editor, false), 'german')
  assert.deepEqual(editor.score.parts[0]?.recorder, {
    size: 'alto',
    system: 'german',
  })
  assert.deepEqual(written(editor.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  const undone = undo(setEditing(editor, true))
  assert.deepEqual(undone.score.parts[0]?.recorder, {
    size: 'soprano',
    system: 'german',
  })
  assert.deepEqual(written(undone.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('selecting a measure takes every note of it in the voice of the selected one', () => {
  const typed = type(toggleNotes(blank()), 'G', 'A', 'B', 'C', 'D')
  const viewing = select(setEditing(typed, false), eventOf(0, 2))
  const editor = selectMeasure(viewing)
  assert.deepEqual(editor.selection, {
    anchor: eventOf(0, 0),
    head: eventOf(0, 3),
    by: 'person',
  })
  assert.equal(editor.mode.name, 'view')
  const whole = selectMeasure(select(openScore(sopranoScore(1)), eventOf(0, 0)))
  assert.equal(whole.selection?.anchor, whole.selection?.head)
})

// The words under the notes of the first measure in a verse: 'ri-' is a
// syllable whose word goes on, and '.' a note with none.
function wordsIn(score: Score, verse = 1): string {
  return voiceAt(score, { part: 0, staff: 0, measure: 0, voice: 0 })
    .events.filter(({ notes }) => notes.length > 0)
    .map(({ lyrics }) => {
      const lyric = lyrics?.find((found) => found.verse === verse)
      return lyric ? lyric.text + (lyric.hyphenAfter ? '-' : '') : '.'
    })
    .join(' ')
}

// The melody's three notes with the verses' text open on them and typed.
function versesTyped(text: string): Editor {
  return typeVerseText(openVerseText(melody()), text)
}

test('the verses typed as text are shown on the notes before they are kept, and are kept as one change', () => {
  const typed = versesTyped('Glo-ri-a\n\nSing to God')
  assert.equal(typed.mode.name, 'lyrics')
  assert.equal(wordsIn(shownScore(typed)), 'Glo- ri- a')
  assert.equal(wordsIn(shownScore(typed), 2), 'Sing to God')
  assert.equal(wordsIn(typed.score), '. . .')

  const kept = keepVerseText(typed)
  assert.equal(openText(kept), undefined)
  assert.equal(kept.mode.name, 'lyrics')
  assert.equal(wordsIn(kept.score), 'Glo- ri- a')
  assert.equal(wordsIn(kept.score, 2), 'Sing to God')
  assert.equal(wordsIn(undo(kept).score), '. . .')
  assert.equal(wordsIn(undo(kept).score, 2), '. . .')
})

test('a held syllable is held as long once it is copied and pasted, and once it is transposed', () => {
  const textOf = ({ score }: Editor) =>
    versesText(score, sungPlaces(score, eventOf(0, 0)))
  const held = toNormal(keepVerseText(versesTyped('oh__')))
  const copied = copy(select(select(held, eventOf(0, 0)), eventOf(0, 2), true))
  const pasted = paste(select(copied, eventOf(1, 0)))
  assert.equal(textOf(pasted), 'oh__ oh__')
  assert.equal(textOf(transpose(pasted, 2)), 'oh__ oh__')
})

test('the verses’ text left by Escape, or kept as it was opened, changes nothing', () => {
  const typed = versesTyped('Glo-ri-a')
  const dropped = dropVerseText(typed)
  assert.equal(openText(dropped), undefined)
  assert.equal(dropped.mode.name, 'lyrics')
  assert.equal(shownScore(dropped), dropped.score)
  assert.equal(wordsIn(dropped.score), '. . .')
  assert.equal(dropped.past.length, typed.past.length)

  const reopened = openVerseText(toNormal(keepVerseText(typed)))
  assert.equal(openText(reopened)?.now, 'Glo-ri-a')
  assert.equal(keepVerseText(reopened).past.length, reopened.past.length)
})

test('the status line names the verses’ text while it is open, and what keeps and leaves it for the keys alone', () => {
  const open = versesTyped('Glo-ri-a')
  assert.deepEqual(statusOf(open, 'keys'), {
    word: 'Words',
    isSelecting: false,
    part: 'As text',
    does: 'Ctrl+Enter keeps.',
    ends: 'Esc cancels.',
  })
  assert.deepEqual(statusOf(open, 'touch'), {
    word: 'Words',
    isSelecting: false,
    part: 'As text',
  })
  assert.equal(statusOf(dropVerseText(open), 'keys').part, undefined)
})

test('the verses’ text says how each verse fits the notes', () => {
  const says = (text: string) => {
    const open = openText(versesTyped(text))
    assert.ok(open)
    return fitOf(open)
  }
  assert.deepEqual(says(''), {
    says: 'No words: 3 notes to fill.',
    isOver: false,
  })
  assert.deepEqual(says('Glo-ri-a\n\nSing'), {
    says: 'Verse 1 fills all 3 notes. Verse 2 stops 2 notes before the last.',
    isOver: false,
  })
  assert.deepEqual(says('Glo-ri-a in ex-cel-sis'), {
    says: 'Verse 1: 4 syllables too many, left out.',
    isOver: true,
  })
})

test('the caret in the verses’ text is at the syllable of one note, and a note’s syllable is found in each verse', () => {
  const open = openText(versesTyped('Glo-ri-a\n\nSing to God'))
  assert.ok(open)
  // The caret in "ri" of the first verse, and in "to" of the second.
  assert.deepEqual(whereAt(open, 5), { verse: 1, place: eventOf(0, 1) })
  assert.deepEqual(whereAt(open, 16), { verse: 2, place: eventOf(0, 1) })
  // Before "a" of the first verse, and before "to" of the second.
  assert.equal(caretAt(open, eventOf(0, 2), 1), 7)
  assert.equal(caretAt(open, eventOf(0, 1), 2), 15)
  // A verse that stops before the note has the caret after its last word.
  const short = openText(versesTyped('Glo\n\nSing'))
  assert.ok(short)
  assert.equal(caretAt(short, eventOf(0, 2), 1), 3)
})

test('a verse’s words move a note later or earlier from the selected note, each as one change, and are never pushed off the end or onto another word', () => {
  const kept = keepVerseText(versesTyped('one two'))
  const atSecond = select(kept, eventOf(0, 1))
  const later = moveVerse(atSecond, 1)
  assert.equal(wordsIn(later.score), 'one . two')
  assert.equal(wordsIn(undo(later).score), 'one two .')
  // The note left with no word takes the next one back.
  assert.equal(wordsIn(moveVerse(later, -1).score), 'one two .')

  const off = moveVerse(later, 1)
  assert.equal(off.notice, 'The last note has a word. Remove it first.')
  assert.equal(wordsIn(off.score), 'one . two')
  const onto = moveVerse(atSecond, -1)
  assert.equal(onto.notice, 'The note before has a word. Remove it first.')
  assert.equal(wordsIn(onto.score), 'one two .')
  const before = moveVerse(select(kept, eventOf(0, 0)), -1)
  assert.equal(before.notice, 'The words start at the first note.')
  assert.equal(wordsIn(before.score), 'one two .')
})

test('words are moved later from a rest as from the note after it, and where there are none the move says so', () => {
  const kept = keepVerseText(versesTyped('one two'))
  const rested = remove(select(toNormal(kept), eventOf(0, 0)))
  const later = moveVerse({ ...rested, mode: kept.mode }, 1)
  assert.equal(later.notice, undefined)
  assert.equal(wordsIn(later.score), '. two')
  const pastLast = select(kept, eventOf(0, 2))
  for (const by of [1, -1] as const) {
    const moved = moveVerse(pastLast, by)
    assert.equal(moved.notice, 'No words from here on.')
    assert.equal(moved.score, kept.score)
  }
})

test('the words as text are those of the selected measures, and of several from Words entered there too, with the box at their first note', () => {
  const typed = typeVerseText(
    openVerseText(ode()),
    'a b c d e f g h i j k l m n o p',
  )
  const words = toNormal(keepVerseText(typed))
  const first = keyed(select(words, eventOf(1, 2)), 'm')
  const two = keyed(first, 'Shift+ArrowRight')
  assert.equal(openText(openVerseText(first))?.now, 'e f g h')
  assert.deepEqual(enterLyrics(first).selection, first.selection)

  assert.equal(openText(openVerseText(two))?.now, 'e f g h i j k l')
  const inLyrics = enterLyrics(two)
  assert.deepEqual(inLyrics.selection?.head, eventOf(1, 0))
  assert.equal(openText(openVerseText(inLyrics))?.now, 'e f g h i j k l')
})

test('a change of the score or the mode from anywhere keeps the words of an open text first, and makes no change with them on other notes', () => {
  const typed = versesTyped('Glo-ri-a')
  const changes: [string, (editor: Editor) => Editor][] = [
    [
      'a note from a panel',
      (editor) =>
        insertNotes(editor, [{ step: 'C', alter: 0, octave: 5 }], 'recorder'),
    ],
    ['a key of a MIDI instrument', (editor) => toggleNotes(editor)],
  ]
  for (const [what, change] of changes) {
    setEditor(typed)
    update(change)
    const { past } = getEditor()
    assert.equal(openText(getEditor()), undefined, what)
    const kept = past[typed.past.length + 1]?.score ?? getEditor().score
    assert.equal(wordsIn(kept), 'Glo- ri- a', what)
  }
  // The text goes on over a change of neither, and Escape still drops it.
  setEditor(typed)
  update((editor) => select(editor, eventOf(0, 0)))
  assert.equal(openText(getEditor())?.now, 'Glo-ri-a')
  update(dropVerseText)
  assert.equal(getEditor().score, typed.score)
  setEditor(undefined)
})

test('more verses, or a longer syllable, than a file can hold are said and left out', () => {
  const verses = (count: number) =>
    Array.from({ length: count }, () => 'la').join('\n\n')
  for (const [text, says] of [
    [verses(21), 'Only the first 20 verses are kept.'],
    ['a'.repeat(1001), 'Only 1000 letters of a syllable are kept.'],
  ] as const) {
    const typed = versesTyped(text)
    const open = openText(typed)
    assert.ok(open)
    assert.deepEqual(fitOf(open), { says, isOver: true })
    const kept = keepVerseText(typed)
    assert.equal(kept.notice, says)
    assert.deepEqual(
      scoreFromFile(scoreToFile(kept.score), kept.score.id).parts,
      kept.score.parts,
    )
  }
  const twenty = keepVerseText(versesTyped(verses(20)))
  assert.equal(twenty.notice, undefined)
  const last: Editor = { ...twenty, mode: { name: 'lyrics', verse: 20 } }
  const past = changeVerse(last, 1)
  assert.deepEqual(past.mode, { name: 'lyrics', verse: 20 })
  assert.equal(past.notice, '20 verses at most.')
})

test('a verse with no words yet is started under the first note that has words, and the first verse is the highest', () => {
  const kept = select(keepVerseText(versesTyped('* two three')), eventOf(0, 2))
  const second = changeVerse(kept, 1)
  assert.deepEqual(second.mode, { name: 'lyrics', verse: 2 })
  assert.deepEqual(second.selection?.head, eventOf(0, 1))
  const first = changeVerse(second, -1)
  assert.deepEqual(first.mode, { name: 'lyrics', verse: 1 })
  assert.deepEqual(first.selection?.head, eventOf(0, 1))
  assert.deepEqual(changeVerse(first, -1).mode, { name: 'lyrics', verse: 1 })
})

// Ode to Joy for piano, in Normal with the third note of its second
// measure selected: four quarters in the right hand over a whole chord.
function ode(): Editor {
  const editing = setEditing(openScore(odeToJoy()), true)
  return select(editing, eventOf(1, 2))
}

// The selected measures, each as its staff and its measure.
function measuresOf(editor: Editor): string[] {
  return selectedMeasures(editor).map(
    ({ staff, measure }) => `staff ${staff}, measure ${measure}`,
  )
}

test("M selects the measure on its staff, M again on both of a piano's staves, and a third M on one again", () => {
  const once = keyed(ode(), 'm')
  assert.deepEqual(once.mode, { name: 'measures', staves: 'one' })
  assert.deepEqual(measuresOf(once), ['staff 0, measure 1'])
  assert.equal(selected(once).length, 4)
  const twice = keyed(once, 'm')
  assert.deepEqual(twice.mode, { name: 'measures', staves: 'part' })
  assert.deepEqual(measuresOf(twice), [
    'staff 0, measure 1',
    'staff 1, measure 1',
  ])
  // The right hand's four quarters and the left hand's whole chord.
  assert.deepEqual(
    selected(twice).map(({ staff, event }) => `${staff}:${event}`),
    ['0:0', '0:1', '0:2', '0:3', '1:0'],
  )
  const thrice = keyed(twice, 'm')
  assert.deepEqual(thrice.mode, { name: 'measures', staves: 'one' })
  assert.deepEqual(measuresOf(thrice), ['staff 0, measure 1'])
})

test('M from Notes enters Measures too, and a part of one staff has no second staff to take', () => {
  const once = keyed(blank(), 'n', 'g', 'a', 'm')
  assert.deepEqual(once.mode, { name: 'measures', staves: 'one' })
  assert.deepEqual(measuresOf(once), ['staff 0, measure 0'])
  const twice = keyed(once, 'm')
  assert.deepEqual(twice.mode, { name: 'measures', staves: 'one' })
  assert.equal(twice.notice, 'This part has one staff.')
  assert.deepEqual(measuresOf(keyed(twice, 'm')), ['staff 0, measure 0'])
})

test('in Measures H and L go by measure, Shift selects more, and Escape ends selecting and then goes back to Normal', () => {
  const start = ode()
  const on = keyed(start, 'm', 'l')
  assert.deepEqual(measuresOf(on), ['staff 0, measure 2'])
  assert.deepEqual(measuresOf(keyed(on, 'h', 'h')), ['staff 0, measure 0'])
  const more = keyed(on, 'm', 'Shift+ArrowRight', 'Shift+ArrowRight')
  assert.deepEqual(measuresOf(more), [
    'staff 0, measure 2',
    'staff 0, measure 3',
    'staff 0, measure 4',
    'staff 1, measure 2',
    'staff 1, measure 3',
    'staff 1, measure 4',
  ])
  assert.deepEqual(measuresOf(keyed(more, 'Shift+ArrowLeft')), [
    'staff 0, measure 2',
    'staff 0, measure 3',
    'staff 1, measure 2',
    'staff 1, measure 3',
  ])
  // The bracket keys go by measure in every mode, and here take it whole.
  assert.deepEqual(measuresOf(keyed(on, ']')), ['staff 0, measure 3'])
  const one = keyed(more, 'Escape')
  assert.deepEqual(one.mode, { name: 'measures', staves: 'part' })
  assert.deepEqual(measuresOf(one), [
    'staff 0, measure 4',
    'staff 1, measure 4',
  ])
  const back = keyed(one, 'Escape')
  assert.deepEqual(back.mode, { name: 'normal' })
  assert.equal(back.score, start.score)
})

test('in Measures R puts repeat signs around the selected measures, and R again takes them off', () => {
  const repeated = keyed(ode(), 'm', 'Shift+ArrowRight', 'r')
  const signs = (editor: Editor) =>
    editor.score.measures
      .slice(0, 4)
      .map(({ repeatStart, repeatEnd }) => [repeatStart, repeatEnd])
  assert.deepEqual(signs(repeated), [
    [undefined, undefined],
    [true, undefined],
    [undefined, true],
    [undefined, undefined],
  ])
  assert.deepEqual(signs(keyed(repeated, 'r')), signs(ode()))
})

test('in Measures 1 makes a first ending with its repeat sign and the second ending after it, and 2 a second ending', () => {
  const endings = (editor: Editor) =>
    editor.score.measures
      .slice(0, 5)
      .map(({ ending, repeatEnd }) => [ending?.join(), repeatEnd])
  const first = keyed(ode(), 'm', 'Shift+ArrowRight', '1')
  assert.deepEqual(endings(first), [
    [undefined, undefined],
    ['1', undefined],
    ['1', true],
    ['2', undefined],
    [undefined, undefined],
  ])
  assert.deepEqual(endings(keyed(first, '1')), endings(ode()))
  // On the measure after it, 2 makes the second ending longer.
  const second = keyed(first, 'l', 'l', '2')
  assert.deepEqual(endings(second).slice(3), [
    ['2', undefined],
    ['2', undefined],
  ])
  assert.deepEqual(endings(keyed(second, '2')), endings(first))
})

// The signs over the first seven measures, '1' and '2' for the endings, and
// the measures in the order they are played up to the seventh.
function repeats(editor: Editor): [string, string] {
  const signs = editor.score.measures
    .slice(0, 7)
    .map(
      ({ repeatStart, ending, repeatEnd }) =>
        (repeatStart ? '|:' : '') +
        (ending?.join() ?? '.') +
        (repeatEnd ? ':|' : ''),
    )
  const played = performScore(editor.score).measures.map(
    ({ measure }) => measure + 1,
  )
  return [signs.join(' '), played.slice(0, played.lastIndexOf(7) + 1).join(' ')]
}

// Ode to Joy in Measures, with these measures selected, counted from one.
function measuresTaken(editor: Editor, from: number, to = from): Editor {
  const start = keyed(select(toNormal(editor), eventOf(from - 1, 0)), 'm')
  return Array.from({ length: to - from }).reduce<Editor>(
    (before) => keyed(before, 'Shift+ArrowRight'),
    start,
  )
}

test('A holds a strummed chord for one measure more and Shift+A for one less, each undone at once, and neither touches a melody', () => {
  const strum = setNotes(guitar().score, eventOf(0, 0), [
    { step: 'E', alter: 0, octave: 3 },
    { step: 'B', alter: 0, octave: 3 },
  ])
  const { score: whole } = setDuration(strum, eventOf(0, 0), {
    base: 'whole',
    dots: 0,
  })
  const start = measuresTaken({ ...guitar(), score: whole }, 1)
  const count = start.score.measures.length
  const longer = keyed(start, 'a')
  assert.equal(longer.score.measures.length, count + 1)
  assert.equal(longer.selection?.head.measure, 0)
  assert.deepEqual(keyed(longer, 'Shift+A').score, start.score)
  assert.deepEqual(keyed(longer, 'l', 'Shift+A').score, start.score)
  assert.deepEqual(keyed(longer, 'u').score, start.score)

  const melody = measuresTaken(ode(), 2)
  const refused = [keyed(melody, 'a'), keyed(melody, 'Shift+A')]
  assert.deepEqual(
    refused.map(({ score, notice }) => [score === melody.score, notice]),
    [
      [true, 'Only a measure of one chord is held longer.'],
      [true, 'No chord is held here.'],
    ],
  )
})

test('a first ending is made, made longer either way, and taken off, always with one end sign and a second after it', () => {
  const made = keyed(measuresTaken(ode(), 4), '1')
  const fourth = ['. . . 1:| 2 . .', '1 2 3 4 1 2 3 5 6 7']
  assert.deepEqual(repeats(made), fourth)
  const both = ['. . 1 1:| 2 . .', '1 2 3 4 1 2 5 6 7']
  assert.deepEqual(repeats(keyed(measuresTaken(made, 3), '1')), both)
  assert.deepEqual(repeats(keyed(measuresTaken(made, 3, 4), '1')), both)
  const longer = keyed(measuresTaken(made, 5), '1')
  assert.deepEqual(repeats(longer), ['. . . 1 1:| 2 .', '1 2 3 4 5 1 2 3 6 7'])
  // From any measure of it, 1 takes off the whole of it and its second.
  const none = ['. . . . . . .', '1 2 3 4 5 6 7']
  for (const measure of [4, 5]) {
    const off = keyed(measuresTaken(longer, measure), '1')
    assert.deepEqual(repeats(off), none)
  }
})

test('a first ending in a repeat takes over its end sign, and taken off leaves the repeat', () => {
  const repeat = keyed(measuresTaken(ode(), 1, 4), 'r')
  const plain = ['|:. . . .:| . . .', '1 2 3 4 1 2 3 4 5 6 7']
  assert.deepEqual(repeats(repeat), plain)
  const last = keyed(measuresTaken(repeat, 4), '1')
  const ended = ['|:. . . 1:| 2 . .', '1 2 3 4 1 2 3 5 6 7']
  assert.deepEqual(repeats(last), ended)
  assert.deepEqual(repeats(keyed(last, '1')), plain)
  // A measure earlier, the sign moves to it, and is not left behind.
  const third = keyed(measuresTaken(repeat, 3), '1')
  const earlier = ['|:. . 1:| 2 . . .', '1 2 3 1 2 4 5 6 7']
  assert.deepEqual(repeats(third), earlier)
})

test('R around measures with endings keeps the end sign at the first, and off takes the endings too', () => {
  const made = keyed(measuresTaken(ode(), 4), '1')
  const around = keyed(measuresTaken(made, 2, 5), 'r')
  const signs = ['. |:. . 1:| 2 . .', '1 2 3 4 2 3 5 6 7']
  assert.deepEqual(repeats(around), signs)
  const none = ['. . . . . . .', '1 2 3 4 5 6 7']
  assert.deepEqual(repeats(keyed(around, 'r')), none)
})

test('R off a repeat that starts in a second ending leaves that ending to its first', () => {
  const made = keyed(measuresTaken(ode(), 2), '1')
  const next = keyed(measuresTaken(made, 3), 'r')
  assert.equal(repeats(next)[0], '. 1:| |:2:| . . . .')
  assert.deepEqual(repeats(keyed(next, 'r')), repeats(made))
  const longer = keyed(measuresTaken(made, 3, 4), 'r')
  assert.equal(repeats(longer)[0], '. 1:| |:2 .:| . . .')
  assert.deepEqual(repeats(keyed(longer, 'r')), repeats(made))
})

test('2 moves where the second ending starts and ends, and leaves the first its own', () => {
  const made = keyed(measuresTaken(ode(), 3, 4), '1')
  const shorter = keyed(measuresTaken(made, 4), '2')
  const moved = ['. . 1:| 2 2 . .', '1 2 3 1 2 4 5 6 7']
  assert.deepEqual(repeats(shorter), moved)
  assert.deepEqual(repeats(keyed(measuresTaken(shorter, 5), '2')), [
    '. . 1:| 2 . . .',
    '1 2 3 1 2 4 5 6 7',
  ])
})

test('an ending that print does not have is refused in words, with the score as it was', () => {
  const made = keyed(measuresTaken(ode(), 4), '1')
  const refused = (start: Editor, key: string, notice: RegExp) => {
    const pressed = keyed(start, key)
    assert.equal(pressed.score, start.score)
    assert.match(pressed.notice ?? '', notice)
  }
  refused(measuresTaken(ode(), 1), '1', /needs music before it/)
  refused(measuresTaken(ode(), 16), '1', /Add a measure after it/)
  refused(measuresTaken(made, 6), '1', /needs music before it/)
  refused(measuresTaken(made, 2), '1', /would have nothing to repeat/)
  refused(measuresTaken(ode(), 1), '2', /follows a first/)
  refused(measuresTaken(made, 7), '2', /follows a first/)
  refused(measuresTaken(made, 4), '2', /all of the first ending/)
  refused(measuresTaken(made, 5), '2', /needs its second/)
  refused(measuresTaken(made, 4), 'r', /starts before its endings/)
  refused(measuresTaken(made, 2, 3), 'r', /would have nothing to repeat/)
  const repeat = keyed(measuresTaken(ode(), 3, 4), 'r')
  refused(measuresTaken(repeat, 2, 3), '1', /repeat starts inside/)
  const next = keyed(measuresTaken(made, 6, 7), 'r')
  refused(measuresTaken(next, 6, 7), '2', /repeat ends inside/)
})

test('measures deleted, added, and pasted among endings leave a first and a second right after it', () => {
  const made = keyed(measuresTaken(ode(), 3, 4), '1')
  assert.deepEqual(repeats(made)[0], '. . 1 1:| 2 . .')
  const noFirst = keyed(measuresTaken(made, 3, 4), 'Ctrl+Backspace')
  assert.deepEqual(repeats(noFirst)[0], '. .:| . . . . .')
  const noSecond = keyed(measuresTaken(made, 5), 'Ctrl+Backspace')
  assert.deepEqual(repeats(noSecond)[0], '. . 1 1:| 2 . .')
  const between = keyed(measuresTaken(made, 4), 'Ctrl+b')
  assert.deepEqual(repeats(between)[0], '. . 1 1:| 2 2 .')
  // Copied measures bring their notes and not their signs.
  const pasted = paste(measuresTaken(copy(measuresTaken(made, 3, 4)), 5))
  assert.deepEqual(repeats(pasted), repeats(made))
})

test('a third ending of an opened file is left alone by 1 and 2', () => {
  const made = keyed(measuresTaken(ode(), 4), '1')
  const third = apply(made, (score) =>
    setMeasureMeta(score, 5, { ending: [3] }),
  )
  for (const key of ['1', '2']) {
    const pressed = keyed(measuresTaken(third, 5), key)
    assert.equal(pressed.score, third.score)
    assert.match(pressed.notice ?? '', /only a plain first or second/)
  }
})

test('R on a repeat with a third ending takes it off whole', () => {
  const made = keyed(measuresTaken(ode(), 2, 4), 'r')
  const three = apply(made, (score) =>
    [1, 2, 3].reduce(
      (changed, pass) =>
        setMeasureMeta(changed, pass + 1, {
          ending: [pass],
          repeatEnd: pass < 3,
        }),
      score,
    ),
  )
  assert.equal(repeats(three)[0], '. |:. 1:| 2:| 3 . .')
  for (const last of [3, 4, 5]) {
    const off = keyed(measuresTaken(three, 2, last), 'r')
    assert.equal(repeats(off)[0], '. . . . . . .')
  }
})

test('in Measures a measure is one, however few notes it has', () => {
  const lower = { part: 0, staff: 1, measure: 1, voice: 0, event: 0 }
  const one = keyed(select(ode(), lower), 'm')
  assert.equal(selected(one).length, 1)
  const moved = transpose(one, 2)
  assert.deepEqual(stavesAt(moved, 1), ['G F E D', 'C+E+A'])
  assert.deepEqual(stavesAt(moved, 0), stavesAt(ode(), 0))
  assert.equal(moved.score.measures[0]?.key.fifths, 0)
  // A slur does not leave the measure for the one after.
  const slurred = keyed(one, 's')
  assert.equal(slurred.score, one.score)
  assert.equal(slurred.notice, 'A slur here needs two notes in one voice.')
})

test('what is set or added at selected measures goes by their first and last, whichever way they were selected', () => {
  const forward = measuresTaken(ode(), 2, 4)
  const backward = keyed(
    measuresTaken(ode(), 4),
    'Shift+ArrowLeft',
    'Shift+ArrowLeft',
  )
  for (const start of [forward, backward]) {
    const keyed3 = typedLine(start, 'key D')
    assert.deepEqual(
      keyed3.score.measures.slice(0, 3).map(({ key }) => key.fifths),
      [0, 2, 2],
    )
    const more = addMeasure(start, 'after')
    assert.deepEqual(stavesAt(more, 4), ['r', 'r'])
    assert.equal(takeStart(start).measure, 1)
  }
})

test('in Measures going from measure to measure does not stop where a voice does', () => {
  const start = keyed(select(twoVoices(), { ...eventOf(0, 0), voice: 1 }), 'm')
  assert.deepEqual(measuresOf(start), ['staff 0, measure 0'])
  assert.deepEqual(measuresOf(keyed(start, 'l')), ['staff 0, measure 1'])
  assert.deepEqual(measuresOf(keyed(start, '$')), ['staff 0, measure 2'])
  const more = keyed(start, 'Shift+ArrowRight', 'Shift+ArrowRight')
  assert.deepEqual(measuresOf(more), [
    'staff 0, measure 0',
    'staff 0, measure 1',
    'staff 0, measure 2',
  ])
  // The selection left for Normal is a run of one voice.
  const { anchor, head } = keyed(more, 'Escape').selection ?? {}
  assert.equal(anchor?.voice, head?.voice)
})

test('every mode but Notes has something selected, however it was come to', () => {
  // In Notes the cursor waits past the last note with nothing selected.
  const past = keyed(blank(2), 'n', '7', 'g', 'a', 'l')
  assert.equal(past.selection, undefined)
  for (const key of ['Escape', 'm', 'w', 'q', '#', 'z']) {
    assert.deepEqual(keyed(past, key).selection?.head, eventOf(1, 0), key)
  }
  assert.equal(measuresDetail(keyed(past, 'm')), '2 of 2')
  // Undo and redo go back to states of Notes, in whatever mode is on.
  const written = keyed(past, 'g', 'Escape', 'm', 'u')
  assert.deepEqual(written.selection?.head, eventOf(1, 0))
  assert.ok(keyed(written, 'Shift+U').selection)
})

test('the dot is refused in Measures, with the modes where it is one', () => {
  const start = ode()
  const editor = keyed(start, 'm', '.')
  assert.equal(editor.score, start.score)
  assert.equal(editor.notice, 'Not in Measures: . is “Dot” in Edit or Notes.')
})

test('delete and slur in Measures act on every selected staff, and U and Shift+U work there', () => {
  const both = keyed(ode(), 'm', 'm')
  const emptied = keyed(both, 'Backspace')
  const upper = { part: 0, staff: 0, measure: 1, voice: 0 }
  const lower = { ...upper, staff: 1 }
  const notesIn = (editor: Editor, voice: typeof upper) =>
    voiceAt(editor.score, voice).events.map(({ notes }) => notes.length)
  assert.deepEqual(notesIn(emptied, upper), [0, 0, 0, 0])
  assert.deepEqual(notesIn(emptied, lower), [0])
  assert.deepEqual(notesIn(keyed(emptied, 'u'), upper), [1, 1, 1, 1])
  assert.equal(keyed(emptied, 'u', 'Shift+U').score, emptied.score)
  // The right hand's four notes get the slur; one chord alone gets none.
  const slurred = keyed(both, 's')
  const marks = voiceAt(slurred.score, upper).events.map(
    ({ slurStart, slurEnd }) => [slurStart, slurEnd],
  )
  assert.deepEqual(marks, [
    [true, undefined],
    [undefined, undefined],
    [undefined, undefined],
    [undefined, true],
  ])
  assert.equal(voiceAt(slurred.score, lower).events[0]?.slurStart, undefined)
})

// A measure's notes on each staff of the first part, one line a voice.
function stavesAt(editor: Editor, measure: number): string[] {
  const { staves } = partAt(editor.score, 0)
  return staves.flatMap((staff) =>
    (staff.measures[measure]?.voices ?? []).map((voice) =>
      voice.events
        .map(({ notes }) => notes.map((n) => n.step).join('+') || 'r')
        .join(' '),
    ),
  )
}

test('measures copied or cut on both staves are pasted on both', () => {
  const both = keyed(ode(), 'm', 'm')
  assert.deepEqual(stavesAt(both, 1), ['G F E D', 'B+D+G'])
  const pasted = keyed(paste(keyed(copy(both), 'l', 'l')), 'Escape')
  assert.deepEqual(stavesAt(pasted, 3), ['G F E D', 'B+D+G'])
  // The one beside it is left as it was.
  assert.deepEqual(stavesAt(pasted, 4), stavesAt(ode(), 4))
  // From the lower staff it is the same, and cutting leaves rests on both.
  const lower = keyed(both, 'j')
  const emptied = cut(lower)
  assert.deepEqual(stavesAt(emptied, 1), ['r r r r', 'r'])
  assert.deepEqual(stavesAt(paste(emptied), 1), ['G F E D', 'B+D+G'])
})

test('one staff copied is pasted on the staff selected, whether or not both are', () => {
  const copied = copy(keyed(ode(), 'm'))
  const onLower = paste(keyed(copied, 'l', 'j'))
  assert.deepEqual(stavesAt(onLower, 2), ['C C D E', 'G F E D'])
  const headOnLower = paste(keyed(copied, 'l', 'j', 'm'))
  assert.deepEqual(stavesAt(headOnLower, 2), ['C C D E', 'G F E D'])
})

// Two measures of two voices, the second voice in the first of them only.
function twoVoices(): Editor {
  const upper = type(setBase(toggleNotes(piano(3)), 'whole'), 'G', 'A')
  const first = select(toNormal(upper), eventOf(0, 0))
  const lower = type(setVoice(toggleNotes(first), 1), 'C')
  return toNormal(lower)
}

test('both voices of copied measures are pasted, each from the measure it is in', () => {
  const start = keyed(
    select(twoVoices(), eventOf(0, 0)),
    'm',
    'Shift+ArrowRight',
  )
  const pasted = paste(keyed(copy(start), 'Escape', 'm'))
  assert.deepEqual(stavesAt(pasted, 1), ['G', 'C', 'r'])
  // The second voice is in the first of the two measures only.
  assert.deepEqual(stavesAt(pasted, 2), ['A', '', 'r'])
})

test('two staves are not pasted into a part of one, and it says why', () => {
  const recorderPart = blank().score.parts[0]
  assert.ok(recorderPart)
  const { score } = piano(2)
  const start = openScore({ ...score, parts: [...score.parts, recorderPart] })
  const copied = copy(keyed(start, 'm', 'm'))
  const there = select(toNormal(copied), { ...eventOf(0, 0), part: 1 })
  const refused = paste(there)
  assert.equal(refused.score, there.score)
  assert.equal(refused.notice, 'Copied two staves. This part has one.')
})

test('a piano part made a recorder part reads the same, and undo brings the piano back', () => {
  const piano = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  let editor = copy(type(openScore(piano), 'G'))
  // The selection and the cursor are on the lower staff, which goes.
  editor = select(editor, { part: 0, staff: 1, measure: 1, voice: 0, event: 0 })
  editor = changeInstrument(editor, 'recorder')
  assert.equal(editor.score.parts[0]?.staves.length, 1)
  assert.deepEqual(written(editor.score, 0), [
    'G5:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.deepEqual(editor.selection?.head, eventOf(1, 0))
  assert.deepEqual(
    [editor.cursor.staff, editor.cursor.measure, editor.cursor.tick],
    [0, 1, 0],
  )
  assert.deepEqual(editor.clipboard, [])
  const undone = undo(editor)
  assert.equal(undone.score.parts[0]?.instrument, 'piano')
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
})

test('a part made a recorder part says how many notes the recorder cannot play', () => {
  const piano = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  let editor = pitchOctave(type(openScore(piano), 'A'), -1)
  editor = changeInstrument(type(editor, 'C'), 'recorder')
  assert.deepEqual(written(editor.score, 0), [
    'A4:quarter',
    'C5:quarter',
    'r:half',
  ])
  assert.equal(
    editor.notice,
    'Now a recorder part. 1 note is out of its range.',
  )
})

test('a piano part with notes in its lower staff stays a piano part', () => {
  const editor = setEditing(openScore(odeToJoy()), true)
  assert.equal(changeInstrument(editor, 'guitar'), editor)
})

test('a piano part has one staff or two as it is told, and the selection stays with its notes', () => {
  const start = select(scoreOf('recorder', 2), eventOf(1, 0))
  assert.equal(
    readLine('staves 1', start).says,
    'This part is not a piano part.',
  )
  const right = changeInstrument(start, 'piano')
  assert.equal(right.score.parts[0]?.staves.length, 1)
  assert.equal(readLine('staves 1', right).says, 'That is how it is already.')
  const left = typedLine(select(right, eventOf(0, 0)), 'clef bass')
  const both = typedLine(select(left, eventOf(1, 0)), 'staves 2')
  // The staff in the bass clef is now the lower one.
  assert.deepEqual(both.selection?.head, { ...eventOf(1, 0), staff: 1 })
  assert.equal(both.cursor.staff, 1)
  const written = type(toggleNotes(both), 'G')
  const alone = typedLine(toNormal(written), 'staves 1')
  assert.equal(alone.score.parts[0]?.staves[0]?.measures[0]?.clef, 'bass')
  assert.equal(alone.selection?.head.staff, 0)
  assert.equal(
    readLine('staves 1', setEditing(openScore(odeToJoy()), true)).says,
    'Both staves have music. Clear one first.',
  )
})

test('a recorder command on another instrument says why it does nothing', () => {
  const piano = setEditing(openScore(odeToJoy()), true)
  const refused = changeRecorderSize(piano, 'alto')
  assert.equal(refused.score, piano.score)
  assert.equal(refused.notice, 'This part is not a recorder part.')
  assert.equal(
    showRecorderSystem(piano, 'german').notice,
    'This part is not a recorder part.',
  )
})

test('a recorder part that changes clef says why it cannot change recorder', () => {
  const mixed = setClef(
    sopranoScore(2),
    { part: 0, staff: 0, measure: 1 },
    'treble',
  )
  const editor = setEditing(openScore(mixed), true)
  const refused = changeRecorderSize(editor, 'alto')
  assert.equal(refused.score, editor.score)
  assert.equal(refused.notice, 'The part changes clef. Give it one clef first.')
})

test('how a score is shown changes while viewing, and undo does not bring the old look back', () => {
  let editor = setEditing(
    openScore(type(toggleNotes(blank()), 'G').score),
    true,
  )
  editor = pitchSteps(editor, 1)
  editor = display(setEditing(editor, false), (score) => ({
    ...score,
    title: 'Shown',
  }))
  assert.equal(editor.score.title, 'Shown')
  const undone = undo(setEditing(editor, true))
  assert.deepEqual(written(undone.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  assert.equal(undone.score.title, 'Shown')
})

test('a row under the staff is switched for the part the selection is in, while viewing', () => {
  const score = odeToJoy()
  const duet = { ...score, parts: [...score.parts, ...score.parts] }
  const second = { part: 1, staff: 0, measure: 0, voice: 0, event: 0 }
  const rows = {
    tablature: 'showTab',
    fingerings: 'showFingerings',
    noteNames: 'showNoteNames',
  } as const
  for (const [id, row] of Object.entries(rows)) {
    const { edit } = commandById(id)
    assert.ok(edit)
    const shown = edit(select(openScore(duet), second), '')
    assert.deepEqual(
      shown.score.parts.map((part) => part[row]),
      [undefined, true],
    )
    assert.deepEqual(
      edit(shown, '').score.parts.map((part) => part[row]),
      [undefined, false],
    )
  }
})

test('undo and cut change nothing while viewing', () => {
  let editor = setEditing(
    openScore(type(toggleNotes(blank()), 'G').score),
    true,
  )
  editor = setEditing(pitchSteps(editor, 1), false)
  assert.equal(undo(editor).score, editor.score)
  const copied = cut(editor)
  assert.equal(copied.score, editor.score)
  assert.equal(copied.clipboard.length, 1)
})

const A3_ON_THIRD = {
  step: 'A',
  alter: 0,
  octave: 3,
  string: 3,
  fret: 2,
} as const
const D4_ON_SECOND = {
  step: 'D',
  alter: 0,
  octave: 4,
  string: 2,
  fret: 3,
} as const

function scoreOf(instrument: Instrument, measures: number): Editor {
  return normalOn(
    newScore({
      id: 'test',
      title: 'Test',
      instrument,
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures,
    }),
  )
}

function guitar(): Editor {
  return scoreOf('guitar', 1)
}

test('a note picked on the neck replaces the note a selected chord has on that string', () => {
  let editor = insertNotes(
    setBase(select(guitar(), eventOf(0, 0)), 'whole'),
    [A3_ON_THIRD, D4_ON_SECOND],
    'guitar',
  )
  editor = apply(editor, (score) => setLyric(score, eventOf(0, 0), 1, 'la'))
  const c4OnSecond = {
    step: 'C',
    alter: 0,
    octave: 4,
    string: 2,
    fret: 1,
  } as const
  editor = pickOnNeck(editor, c4OnSecond, (note) => note.string === 2)
  const event = eventAt(editor.score, eventOf(0, 0))
  assert.deepEqual(event.notes, [A3_ON_THIRD, c4OnSecond])
  assert.deepEqual(event.duration, { base: 'whole', dots: 0 })
  assert.deepEqual(event.lyrics, [{ verse: 1, text: 'la' }])
})

test('a note picked on the neck in Notes is written at the cursor', () => {
  const editor = pickOnNeck(toggleNotes(guitar()), A3_ON_THIRD, () => false)
  assert.deepEqual(eventAt(editor.score, eventOf(0, 0)).notes, [A3_ON_THIRD])
  assert.equal(editor.cursor.tick, 6720)
})

function piano(measures = 1): Editor {
  return scoreOf('piano', measures)
}

// The fingers of an event's notes, from the lowest: a number, a plucking
// finger's letter, both together, or a dash for none.
function fingersAt(editor: Editor, ref: EventRef): string[] {
  return eventAt(editor.score, ref).notes.map(
    ({ finger: number, pluck }) => `${number ?? ''}${pluck ?? ''}` || '-',
  )
}

function commandTitled(title: string) {
  const command = COMMANDS.find((one) => one.title === title)
  assert.ok(command?.edit)
  return { ...command, edit: command.edit }
}

test('the fermata command holds the selected notes and rests, and lets them go again', () => {
  const { edit, key } = commandTitled('Fermata')
  assert.equal(key, 'Shift+Y')
  let editor = toggleNotes(type(toggleNotes(blank()), 'G', 'A'))
  editor = select(select(editor, eventOf(0, 1)), eventOf(0, 2), true)
  editor = edit(editor, '')
  const held = (event: number) =>
    eventAt(editor.score, eventOf(0, event)).fermata
  assert.deepEqual([held(0), held(1), held(2)], [undefined, true, true])
  assert.equal(written(editor.score, 0)[2], 'r:half')
  editor = hold(editor)
  assert.deepEqual([held(1), held(2)], [undefined, undefined])
  assert.equal(eventAt(undo(editor).score, eventOf(0, 1)).fermata, true)
})

// A half note on the fourth beat, cut by the barline into two tied quarters.
function cutByTheBarline(): Editor {
  let editor = type(toggleNotes(piano(2)), 'C', 'D', 'E')
  editor = toggleNotes(type(setBase(editor, 'half'), 'F'))
  assert.equal(written(editor.score, 0)[3], 'F5:quarter~')
  assert.equal(written(editor.score, 1)[0], 'F5:quarter')
  return editor
}

test('a fermata on a note cut by a barline is on its last piece, whichever is selected', () => {
  const cut = cutByTheBarline()
  const [struck, held] = [eventOf(0, 3), eventOf(1, 0)]
  const both = select(select(cut, struck), held, true)
  for (const selection of [select(cut, struck), select(cut, held), both]) {
    const on = hold(selection)
    assert.equal(eventAt(on.score, struck).fermata, undefined)
    assert.equal(eventAt(on.score, held).fermata, true)
    assert.equal(eventAt(hold(on).score, held).fermata, undefined)
  }
})

test('the finger of a note cut by a barline is on its first piece, whichever is selected', () => {
  const cut = cutByTheBarline()
  for (const piece of [eventOf(0, 3), eventOf(1, 0)]) {
    const fingered = finger(select(cut, piece), '4')
    assert.deepEqual(fingersAt(fingered, eventOf(0, 3)), ['4'])
    assert.deepEqual(fingersAt(fingered, eventOf(1, 0)), ['-'])
  }
})

test('the finger command asks, and gives a piano note the finger typed', () => {
  const { edit, ask } = commandTitled('Finger for this note')
  assert.ok(ask)
  let editor = toggleNotes(type(toggleNotes(piano()), 'C', 'D'))
  editor = edit(select(editor, eventOf(0, 1)), '2')
  assert.deepEqual(fingersAt(editor, eventOf(0, 0)), ['-'])
  assert.deepEqual(fingersAt(editor, eventOf(0, 1)), ['2'])
  editor = finger(editor, '3')
  assert.deepEqual(fingersAt(editor, eventOf(0, 1)), ['3'])
  editor = finger(editor, '')
  assert.deepEqual(fingersAt(editor, eventOf(0, 1)), ['-'])
  assert.deepEqual(fingersAt(undo(editor), eventOf(0, 1)), ['3'])
})

test('a chord takes a finger for each note from the lowest, and a dash leaves one out', () => {
  let editor = toggleStacking(toggleNotes(piano()))
  editor = type(editor, 'C', 'E', 'G')
  editor = select(toggleNotes(editor), eventOf(0, 0))
  assert.equal(written(editor.score, 0)[0], 'C5+E5+G5:quarter')
  assert.deepEqual(fingersAt(finger(editor, '1 3 5'), eventOf(0, 0)), [
    '1',
    '3',
    '5',
  ])
  assert.deepEqual(fingersAt(finger(editor, '- - 5'), eventOf(0, 0)), [
    '-',
    '-',
    '5',
  ])
  const fingered = finger(editor, '1 2')
  assert.deepEqual(fingersAt(fingered, eventOf(0, 0)), ['1', '2', '-'])
  // An answer says them all anew: what it leaves out is cleared.
  assert.deepEqual(fingersAt(finger(fingered, '- - 4'), eventOf(0, 0)), [
    '-',
    '-',
    '4',
  ])
})

test('one finger given to a chord goes on its lowest note that has none, or on the one that is picked, and takes none away', () => {
  const chord = select(editingOde(), LEFT_HAND)
  const once = finger(chord, '5')
  assert.deepEqual(fingersAt(once, LEFT_HAND), ['5', '-', '-'])
  assert.deepEqual(fingersAt(finger(once, '3'), LEFT_HAND), ['5', '3', '-'])
  const gap = finger(chord, '5 - 1')
  assert.deepEqual(fingersAt(finger(gap, '3'), LEFT_HAND), ['5', '3', '1'])
  const all = finger(chord, '5 3 1')
  const refused = finger(all, '4')
  assert.equal(refused.score, all.score)
  assert.equal(
    refused.notice,
    'Each note has a finger. ; picks the one to change.',
  )
  const picked = finger(pick(all, LEFT_HAND, 1), '4')
  assert.deepEqual(fingersAt(picked, LEFT_HAND), ['5', '4', '1'])
})

test('a guitar note takes a fretting finger from 0 to 4, a plucking finger, or both, one beside the other', () => {
  let editor = pickOnNeck(toggleNotes(guitar()), A3_ON_THIRD, () => false)
  editor = select(toggleNotes(editor), eventOf(0, 0))
  assert.deepEqual(fingersAt(finger(editor, '0'), eventOf(0, 0)), ['0'])
  assert.deepEqual(fingersAt(finger(editor, 'm'), eventOf(0, 0)), ['m'])
  assert.deepEqual(fingersAt(finger(editor, '2i'), eventOf(0, 0)), ['2i'])
  assert.deepEqual(fingersAt(finger(editor, 'P'), eventOf(0, 0)), ['p'])
  const fretted = finger(editor, '2')
  assert.deepEqual(fingersAt(finger(fretted, 'i'), eventOf(0, 0)), ['2i'])
  const { string, fret } =
    eventAt(finger(editor, '2i').score, eventOf(0, 0)).notes[0] ?? {}
  assert.deepEqual([string, fret], [3, 2])
})

test('a finger the instrument has not, or more fingers than notes, changes nothing and says why', () => {
  let onPiano = toggleNotes(type(toggleNotes(piano()), 'C'))
  onPiano = finger(select(onPiano, eventOf(0, 0)), '4')
  for (const [answer, notice] of [
    ['0', 'A piano finger is 1 to 5.'],
    ['6', 'A piano finger is 1 to 5.'],
    ['p', 'A piano finger is 1 to 5.'],
    ['12', 'A piano finger is 1 to 5.'],
    ['1 2', 'There are more fingers than notes here.'],
  ] as const) {
    const refused = finger(onPiano, answer)
    assert.equal(refused.notice, notice)
    assert.equal(refused.score, onPiano.score)
  }
  assert.equal(
    finger(select(onPiano, eventOf(0, 1)), '1').notice,
    'A rest has no finger.',
  )
  let onGuitar = pickOnNeck(toggleNotes(guitar()), A3_ON_THIRD, () => false)
  onGuitar = select(toggleNotes(onGuitar), eventOf(0, 0))
  for (const answer of ['5', 'c', 'pi']) {
    const refused = finger(onGuitar, answer)
    assert.equal(refused.notice, 'A guitar finger is 0 to 4, or p, i, m, or a.')
    assert.equal(refused.score, onGuitar.score)
  }
  let onRecorder = toggleNotes(type(toggleNotes(blank()), 'G'))
  onRecorder = finger(select(onRecorder, eventOf(0, 0)), '1')
  assert.equal(onRecorder.notice, 'A recorder part has no finger numbers.')
})

test('copied notes are pasted with their fingers and fermatas on the same instrument, and with no fingers on another', () => {
  const guitarPart = guitar().score.parts[0]
  assert.ok(guitarPart)
  const both = piano().score
  let editor = normalOn({ ...both, parts: [...both.parts, guitarPart] })
  editor = toggleNotes(type(toggleNotes(editor), 'C'))
  editor = hold(finger(select(editor, eventOf(0, 0)), '2'))
  const copied = copy(editor)
  const onPiano = paste(select(copied, eventOf(0, 1)))
  assert.deepEqual(fingersAt(onPiano, eventOf(0, 1)), ['2'])
  assert.equal(eventAt(onPiano.score, eventOf(0, 1)).fermata, true)
  const first = { ...eventOf(0, 0), part: 1 }
  const onGuitar = paste(select(copied, first))
  assert.deepEqual(fingersAt(onGuitar, first), ['-'])
  assert.equal(eventAt(onGuitar.score, first).fermata, true)
})

test('a guitar’s note pasted on a piano’s staff leaves its string and fret behind', () => {
  const guitarPart = guitar().score.parts[0]
  assert.ok(guitarPart)
  const [staff] = guitarPart.staves
  assert.ok(staff)
  const event: Event = {
    duration: { base: 'whole', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 4, string: 2, fret: 1 }],
  }
  const measures = staff.measures.map((measure, index) =>
    index === 0 ? { ...measure, voices: [{ events: [event] }] } : measure,
  )
  const frettedPart = { ...guitarPart, staves: [{ ...staff, measures }] }
  const both = piano().score
  const fretted = { ...both, parts: [...both.parts, frettedPart] }
  const first = { ...eventOf(0, 0), part: 1 }
  const copied = copy(select(keyed(openScore(fretted), 'e'), first))
  const onPiano = paste(select(copied, eventOf(0, 0)))
  assert.deepEqual(eventAt(onPiano.score, eventOf(0, 0)).notes, [
    { step: 'C', alter: 0, octave: 4 },
  ])
})

test('a copied note is pasted with the small notes before it and its ornament', () => {
  const written = type(toggleNotes(blank()), 'G', 'A')
  const first = select(keyed(written, 'Escape'), eventOf(0, 0))
  const marked = typedLine(typedLine(first, 'grace f slur'), 'trill')
  const pasted = paste(select(copy(marked), eventOf(0, 1)))
  const { grace, ornament } = eventAt(pasted.score, eventOf(0, 1))
  assert.deepEqual(grace, {
    pitches: [{ step: 'F', alter: 1, octave: 4 }],
    slashed: true,
    slurred: true,
  })
  assert.deepEqual(ornament, { kind: 'trill' })
})

test('a note played on a MIDI instrument is written as its letter key writes it', () => {
  const half = setBase(toggleNotes(blank()), 'half')
  const typed = type(half, 'G', 'A')
  // G4 and A4.
  const played = playNote(playNote(half, 67, false), 69, false)
  assert.deepEqual(written(played.score, 0), ['G4:half', 'A4:half'])
  assert.deepEqual(played.score, typed.score)
  assert.deepEqual(played.cursor, typed.cursor)
  assert.deepEqual(played.selection, typed.selection)
  assert.deepEqual(undo(played).score, typed.past.at(-1)?.score)
})

test('a played note is spelled in the key and takes the octave played', () => {
  // G major has F sharp, and no letter key reaches two octaves in one go.
  const played = playNote(playNote(toggleNotes(blank()), 66, false), 90, false)
  assert.deepEqual(written(played.score, 0), [
    'F#4:quarter',
    'F#6:quarter',
    'r:half',
  ])
})

test('a key struck while another is held goes into its chord', () => {
  const entering = toggleNotes(blank())
  const chord = playNote(
    playNote(playNote(entering, 60, false), 64, true),
    67,
    true,
  )
  const next = playNote(chord, 72, false)
  assert.deepEqual(written(next.score, 0), [
    'C4+E4+G4:quarter',
    'C5:quarter',
    'r:half',
  ])
})

test('a played note is not written outside Notes', () => {
  const editing = setEditing(blank(), true)
  assert.equal(playNote(editing, 60, false), editing)
})

test('a measure a take was unsure of has nothing left to pass once its note is changed, until that is undone', () => {
  const take = {
    notes: [{ midi: 79, start: 0, end: 2, isUnsure: true }],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const editing = setEditing(blank(), true)
  const heard = writeLine(editing.score, take, takeStart(editing))
  const taken = commit(editing, heard, {})
  assert.equal(unsureOfTakes(taken.score).length, 1)
  const changed = pitchSteps(select(taken, eventOf(0, 0)), 1)
  assert.deepEqual(written(changed.score, 0), ['A5:whole'])
  assert.deepEqual(issuesOf(changed.score), [])
  // Moved back, it has been looked at all the same.
  assert.deepEqual(unsureOfTakes(pitchSteps(changed, -1).score), [])
  assert.equal(unsureOfTakes(undo(changed).score).length, 1)
})

// A piano score with C, D, E, F, and G written as quarters in the right
// hand, in Normal with the first of them selected.
function fiveNotes(): Editor {
  const typed = type(toggleNotes(piano(2)), 'C', 'D', 'E', 'F', 'G')
  return select(toNormal(typed), eventOf(0, 0))
}

// The finger of each event of the first staff's first measures.
function fingersIn(editor: Editor): string[] {
  return [eventOf(0, 0), eventOf(0, 1), eventOf(0, 2), eventOf(0, 3)]
    .concat(eventOf(1, 0))
    .map((ref) => fingersAt(editor, ref).join(' '))
}

test('Fingers is entered with # from Normal and from Notes, and left with Escape', () => {
  const fromNormal = keyed(fiveNotes(), '#')
  assert.deepEqual(fromNormal.mode, { name: 'fingers', otherSide: false })
  const fromNotes = keyed(piano(), 'n', 'c', '#')
  assert.equal(fromNotes.mode.name, 'fingers')
  // The note just written is the one to finger.
  assert.deepEqual(fromNotes.selection?.head, eventOf(0, 0))
  assert.deepEqual(keyed(fromNormal, 'Escape').mode, { name: 'normal' })
})

test('a passage is fingered with one key a note, and each key goes on to the next note', () => {
  const editor = keyed(fiveNotes(), '#', '1', '2', '3', '4', '5')
  assert.deepEqual(fingersIn(editor), ['1', '2', '3', '4', '5'])
  // After the last note there is none to go on to, and the mode says so.
  assert.deepEqual(editor.selection?.head, eventOf(1, 0))
  assert.equal(editor.notice, 'That was the last note to finger here.')
  assert.equal(editor.past.length - fiveNotes().past.length, 5)
})

test('a digit in Fingers changes no length, and a digit a piano has no finger for is refused', () => {
  const start = keyed(fiveNotes(), '#')
  const refused = keyed(start, '6')
  assert.equal(refused.score, start.score)
  assert.equal(
    refused.notice,
    '6 does nothing in Fingers here. A piano finger is 1 to 5.',
  )
  assert.equal(
    keyed(start, '0').notice,
    '0 does nothing in Fingers here. A piano finger is 1 to 5.',
  )
  assert.deepEqual(written(keyed(start, '5').score, 0), written(start.score, 0))
})

test('a chord takes a finger for each note from the lowest before the next note is gone to', () => {
  let editor = type(toggleNotes(piano(1)), 'C')
  editor = typeChordNote(typeChordNote(editor, 'E'), 'G')
  editor = keyed(type(editor, 'D'), 'Escape')
  const chord = keyed(select(editor, eventOf(0, 0)), '#', '1', '3')
  assert.deepEqual(fingersAt(chord, eventOf(0, 0)), ['1', '3', '-'])
  assert.deepEqual(chord.selection?.head, eventOf(0, 0))
  assert.equal(fingersDetail(chord), 'right hand, above · note 3 of 3')
  const done = keyed(chord, '5', '2')
  assert.deepEqual(fingersAt(done, eventOf(0, 0)), ['1', '3', '5'])
  assert.deepEqual(fingersAt(done, eventOf(0, 1)), ['2'])
})

test('a dash leaves a note of a chord without a finger and goes on', () => {
  let editor = type(toggleNotes(piano(1)), 'C')
  editor = keyed(typeChordNote(typeChordNote(editor, 'E'), 'G'), 'Escape')
  const fingered = keyed(editor, '#', '1', '-', '5')
  assert.deepEqual(fingersAt(fingered, eventOf(0, 0)), ['1', '-', '5'])
  // A dash on a note that had a finger takes it off.
  const again = keyed(select(fingered, eventOf(0, 0)), '-')
  assert.deepEqual(fingersAt(again, eventOf(0, 0)), ['-', '-', '5'])
})

test('moving to another note starts its chord again from the lowest note', () => {
  let editor = type(toggleNotes(piano(1)), 'C')
  editor = typeChordNote(editor, 'E')
  editor = typeChordNote(type(editor, 'D'), 'F')
  const moved = keyed(select(toNormal(editor), eventOf(0, 0)), '#', '1', 'l')
  assert.deepEqual(moved.selection, single(eventOf(0, 1)))
  const fingered = keyed(moved, '2')
  assert.deepEqual(fingersAt(fingered, eventOf(0, 0)), ['1', '-'])
  assert.deepEqual(fingersAt(fingered, eventOf(0, 1)), ['2', '-'])
})

test("a tilde puts the next number, and only that one, on the side that is not its hand's", () => {
  const editor = keyed(fiveNotes(), '#', '~', '1', '2')
  const [crossing, plain] = [eventOf(0, 0), eventOf(0, 1)].map(
    (ref) => eventAt(editor.score, ref).notes[0],
  )
  // The upper staff is the right hand, whose numbers stand over it.
  assert.deepEqual([crossing?.finger, crossing?.fingerSide], [1, 'below'])
  assert.deepEqual([plain?.finger, plain?.fingerSide], [2, undefined])
  // A plain number on the same note puts it back on its hand's side.
  const back = keyed(select(editor, eventOf(0, 0)), '1')
  assert.equal(
    eventAt(back.score, eventOf(0, 0)).notes[0]?.fingerSide,
    undefined,
  )
  // On the lower staff the left hand's numbers stand under, and the other
  // side is over.
  const lower = { part: 0, staff: 1, measure: 0, voice: 0, event: 0 }
  const left = keyed(piano(), 'j', 'n', 'c', '#', '~', '5')
  assert.deepEqual(
    [
      eventAt(left.score, lower).notes[0]?.finger,
      eventAt(left.score, lower).notes[0]?.fingerSide,
    ],
    [5, 'above'],
  )
})

test('Backspace in Fingers takes the fingers off the note and never the note', () => {
  let editor = type(toggleNotes(piano(1)), 'C')
  editor = keyed(typeChordNote(editor, 'E'), 'Escape')
  const fingered = keyed(editor, '#', '1', '3')
  const bare = keyed(select(fingered, eventOf(0, 0)), 'Backspace')
  assert.deepEqual(fingersAt(bare, eventOf(0, 0)), ['-', '-'])
  assert.deepEqual(written(bare.score, 0), written(fingered.score, 0))
  assert.deepEqual(bare.selection, single(eventOf(0, 0)))
  // With nothing left to take off, it still leaves the note alone.
  assert.equal(keyed(bare, 'Backspace').score, bare.score)
})

test('a rest takes no finger, and a key on one says so', () => {
  const editor = keyed(piano(), '#', '1')
  assert.equal(editor.notice, 'A rest has no finger.')
  assert.equal(editor.past.length, 0)
})

test('a finger goes on to the next note that sounds, past rests and the rest of a note cut by a barline', () => {
  const cut = keyed(select(cutByTheBarline(), eventOf(0, 2)), '#', '3', '4')
  assert.deepEqual(fingersAt(cut, eventOf(0, 2)), ['3'])
  // The F is struck before the barline, so its finger is there.
  assert.deepEqual(fingersAt(cut, eventOf(0, 3)), ['4'])
  assert.deepEqual(fingersAt(cut, eventOf(1, 0)), ['-'])
  let rested = typeRest(type(toggleNotes(piano(1)), 'C'))
  rested = select(toNormal(type(rested, 'E')), eventOf(0, 0))
  const fingered = keyed(rested, '#', '1', '2')
  assert.deepEqual(fingersAt(fingered, eventOf(0, 0)), ['1'])
  assert.deepEqual(fingersAt(fingered, eventOf(0, 2)), ['2'])
})

test('on a guitar staff a digit is a fretting finger and a letter a plucking finger, each going on', () => {
  const typed = keyed(guitar(), 'n', 'e', 'g', 'b', 'Escape')
  const fingers = (editor: Editor) =>
    [0, 1, 2].map((event) => fingersAt(editor, eventOf(0, event)).join())
  const fingered = keyed(select(typed, eventOf(0, 0)), '#', '0', 'i', '4')
  assert.deepEqual(fingers(fingered), ['0', 'i', '4'])
  // A note that needs both has the second after a step back.
  const both = keyed(fingered, 'h', '2')
  assert.deepEqual(fingersAt(both, eventOf(0, 1)), ['2i'])
  // M and P are fingers here, so Measures and the panel wait for Escape.
  const plucked = keyed(select(both, eventOf(0, 0)), 'p', 'm')
  assert.equal(plucked.mode.name, 'fingers')
  assert.deepEqual(fingers(plucked), ['0p', '2m', '4'])
  assert.equal(
    keyed(both, '5').notice,
    '5 does nothing in Fingers here. A guitar finger is 0 to 4, or p, i, m, or a.',
  )
})

test('on a piano staff M and P are not fingers, so M still goes to Measures', () => {
  assert.equal(keyed(fiveNotes(), '#', 'm').mode.name, 'measures')
  assert.equal(
    commandFor(press('p'), at('fingers', 'piano'))?.title,
    'Fingering',
  )
})

test('a recorder staff has nothing to enter in Fingers, and its keys say so', () => {
  const editor = keyed(melody(), '#')
  assert.equal(editor.mode.name, 'fingers')
  assert.equal(fingersDetail(editor), 'a recorder part takes none')
  for (const [key, shown] of [
    ['1', '1'],
    ['-', '-'],
    ['Backspace', 'Backspace'],
  ] as const) {
    const refused = keyed(editor, key)
    assert.equal(refused.score, editor.score)
    assert.equal(
      refused.notice,
      `${shown} does nothing in Fingers here. A recorder part has no finger numbers.`,
    )
  }
  // Neither the hints nor the list of keys show a key of the mode.
  const ownKeys = (instrument: Instrument) =>
    keysIn(at('fingers', instrument)).filter(
      ({ command }) => command.in === 'fingers',
    )
  assert.deepEqual(ownKeys('recorder'), [])
  assert.deepEqual(hintsAt(at('fingers', 'recorder')).slice(0, 1), [
    'N writes notes',
  ])
  assert.deepEqual(
    ownKeys('piano').map(({ keys }) => keys.join()),
    ['1', '2', '3', '4', '5', '~,X', '-', 'Backspace'],
  )
})

// The notes of every voice with their lengths, and nothing marked on them.
function notesOf(editor: Editor): string {
  return JSON.stringify(
    editor.score.parts.map(({ staves }) =>
      staves.map(({ measures }) =>
        measures.map(({ voices }) =>
          voices.map(({ events }) =>
            events.map(({ notes, duration }) => [
              duration,
              notes.map(({ step, alter, octave }) => [step, alter, octave]),
            ]),
          ),
        ),
      ),
    ),
  )
}

// The keys that change the notes, in each mode that has any. Every other
// mode is for something else, and none of its keys touches a note.
const PITCH_KEYS = [
  ...['ArrowUp', 'Shift+K', 'ArrowDown', 'Shift+J'],
  ...['Ctrl+ArrowUp', 'Ctrl+Shift+K', 'Ctrl+ArrowDown', 'Ctrl+Shift+J'],
  ...['+', '-'],
]
const TAKING_KEYS = ['Backspace', 'Ctrl+X', 'Ctrl+V', 'Ctrl+Backspace']
const CHORD_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map(
  (step) => `Shift+${step}`,
)
// A longer length would take the place of the note after, so only the
// shorter ones change the selected note.
const SHORTER_KEYS = ['1', '2', '3', '4']
// Halving a note leaves a rest after it. Holding a note changes one only
// where a rest follows it, and these notes have none.
const HALVING_KEY = 'Shift+X'
const CHANGING_KEYS: Partial<Record<ModeName, string[]>> = {
  normal: [
    ...PITCH_KEYS,
    ...TAKING_KEYS,
    ...CHORD_KEYS,
    ...SHORTER_KEYS,
    HALVING_KEY,
  ],
  notes: [
    ...PITCH_KEYS,
    ...TAKING_KEYS,
    ...CHORD_KEYS,
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G', '0', 'T'],
  ],
  // 1 and 2 are the endings there, and 7 fits none of its quarters.
  measures: [...PITCH_KEYS, ...TAKING_KEYS, '3', '4', HALVING_KEY],
}

// The keys that change anything else a score holds, whatever field it is in,
// where the notes stay as they are.
const EVERYWHERE_MARKED = [
  ...['S', 'Shift+N', 'Shift+O', 'Shift+S', 'Shift+V', 'Shift+Y'],
]
const FINGER_KEYS = {
  piano: ['1', '2', '3', '4', '5'],
  guitar: ['0', '1', '2', '3', '4', 'P', 'I', 'M', 'A'],
  recorder: [],
}
function markingKeys(mode: ModeName, instrument: Instrument): string[] {
  const hairpins = ['<', '>']
  const pedal = instrument === 'piano' ? ['Shift+P'] : []
  if (mode === 'view' || mode === 'lyrics' || mode === 'chords') return []
  if (mode === 'notes') return EVERYWHERE_MARKED
  if (mode === 'fingers') {
    return [...EVERYWHERE_MARKED, ...FINGER_KEYS[instrument]]
  }
  if (mode === 'measures') {
    return [...EVERYWHERE_MARKED, ...hairpins, ...pedal, 'R']
  }
  return [...EVERYWHERE_MARKED, ...hairpins, ...pedal]
}

// These notes are in a soprano recorder's lower octave, so it has none an
// octave under them.
function isPastRange(key: string, instrument: Instrument): boolean {
  const isOctaveDown = key === 'Ctrl+ArrowDown' || key === 'Ctrl+Shift+J'
  return instrument === 'recorder' && isOctaveDown
}

test('no key changes a note in a mode that is for something else, nor a mark but where it is meant to, on any instrument', () => {
  for (const instrument of INSTRUMENTS) {
    const typed = keyed(scoreOf(instrument, 2), 'n', 'g', 'a', 'b', 'c')
    const normal = select(toNormal(typed), eventOf(0, 1))
    // Nothing to undo, so that undo is not among the keys that change.
    const ready = { ...copy(select(normal, eventOf(0, 2))), past: [] }
    const editing = select(ready, eventOf(0, 1))
    for (const mode of MODES) {
      const entered = goTo(editing, mode)
      assert.equal(entered.mode.name, mode)
      // The next note's length is another's, so that any letter changes one.
      const there = mode === 'notes' ? keyed(entered, '4') : entered
      const keys = new Set(COMMANDS.flatMap(keysOf))
      const changing = [...keys].filter(
        (key) =>
          key !== 'Ctrl+B' && notesOf(keyed(there, key)) !== notesOf(there),
      )
      assert.deepEqual(
        changing.toSorted(),
        (CHANGING_KEYS[mode] ?? [])
          .filter((key) => !isPastRange(key, instrument))
          .toSorted(),
        `in ${mode} on a ${instrument} staff`,
      )
      const marking = [...keys].filter((key) => {
        const after = keyed(there, key)
        return (
          notesOf(after) === notesOf(there) &&
          JSON.stringify(after.score) !== JSON.stringify(there.score)
        )
      })
      assert.deepEqual(
        marking.toSorted(),
        markingKeys(mode, instrument).toSorted(),
        `marks in ${mode} on a ${instrument} staff`,
      )
    }
  }
})

test('the status line says the hand and the side a number goes on, and the note of a chord that is next', () => {
  const right = keyed(fiveNotes(), '#')
  assert.equal(fingersDetail(right), 'right hand, above')
  assert.equal(fingersDetail(keyed(right, '~')), 'right hand, below')
  assert.equal(fingersDetail(keyed(right, 'j')), 'left hand, below')
  let chord = type(toggleNotes(piano(1)), 'C')
  chord = keyed(typeChordNote(chord, 'E'), 'Escape', '#', '1')
  assert.equal(fingersDetail(chord), 'right hand, above · note 2 of 2')
  const strummed = keyed(guitar(), 'n', 'e', '#')
  assert.equal(fingersDetail(strummed), '0 to 4 left · p i m a right')
  const stacked = keyed(guitar(), 'n', 'o', 'e', 'g', '#')
  assert.equal(fingersDetail(stacked), '0 to 4 · p i m a · note 1 of 2')
})

test('after undo and redo in a chord the next number goes where the last one was taken from', () => {
  let editor = type(toggleNotes(piano(1)), 'C')
  editor = typeChordNote(typeChordNote(editor, 'E'), 'G')
  editor = select(toNormal(type(editor, 'D')), eventOf(0, 0))
  const chord = (after: Editor) => fingersAt(after, eventOf(0, 0))
  const one = keyed(editor, '#', '1')
  assert.deepEqual(chord(keyed(one, 'u', '2')), ['2', '-', '-'])
  const all = keyed(one, '3', '5')
  assert.deepEqual(chord(keyed(all, 'u', '4')), ['1', '3', '4'])
  assert.deepEqual(chord(keyed(all, 'u', 'u', 'Shift+U', '4')), ['1', '3', '4'])
  // Left and come back to, the chord starts from its lowest note.
  const back = keyed(one, 'l', 'h')
  assert.equal(fingersDetail(back), 'right hand, above · note 1 of 3')
  assert.deepEqual(chord(keyed(back, '2')), ['2', '-', '-'])
})

test('a key too many after the last note writes over nothing and says so', () => {
  const done = keyed(fiveNotes(), '#', '1', '2', '3', '4', '5')
  assert.equal(fingersDetail(done), 'last note done')
  const more = keyed(done, '3')
  assert.equal(more.score, done.score)
  assert.equal(more.notice, 'Last note done. Backspace removes its fingers.')
  const again = keyed(more, 'Backspace', '3')
  assert.deepEqual(fingersIn(again), ['1', '2', '3', '4', '3'])
  // Gone back to, it is a note like any other.
  assert.deepEqual(fingersIn(keyed(done, 'h', 'l', '2'))[4], '2')
})

test('U and Y undo and redo a finger in Fingers', () => {
  const fingered = keyed(fiveNotes(), '#', '1', '2')
  const undone = keyed(fingered, 'u')
  assert.deepEqual(fingersIn(undone).slice(0, 2), ['1', '-'])
  assert.equal(undone.mode.name, 'fingers')
  assert.deepEqual(fingersIn(keyed(undone, 'Shift+U')).slice(0, 2), ['1', '2'])
})

test('Shift+Y puts a fermata on the note just written, on the selected notes, and on both staves of selected measures', () => {
  const held = (editor: Editor, ref: EventRef) =>
    eventAt(editor.score, ref).fermata
  const writing = keyed(blank(), 'n', 'g', 'a', 'Shift+Y')
  assert.equal(writing.mode.name, 'notes')
  assert.deepEqual(
    [held(writing, eventOf(0, 0)), held(writing, eventOf(0, 1))],
    [undefined, true],
  )
  const normal = keyed(ode(), 'Shift+ArrowRight', 'Shift+Y')
  assert.deepEqual(
    [0, 1, 2, 3].map((event) => held(normal, eventOf(1, event))),
    [undefined, undefined, true, true],
  )
  assert.equal(held(keyed(normal, 'Shift+Y'), eventOf(1, 3)), undefined)
  const lower = { part: 0, staff: 1, measure: 1, voice: 0, event: 0 }
  const both = keyed(ode(), 'm', 'm', 'Shift+Y')
  assert.deepEqual(
    [held(both, eventOf(1, 0)), held(both, eventOf(1, 3)), held(both, lower)],
    [true, true, true],
  )
})

test('the signs some keyboards type only over a letter have a second key', () => {
  assert.deepEqual(keyed(ode(), 'End').selection, single(eventOf(15, 0)))
  assert.deepEqual(keyed(ode(), 'End', 'Home').selection, single(eventOf(0, 0)))
  const crossed = keyed(fiveNotes(), '#', 'x', '1')
  assert.equal(
    eventAt(crossed.score, eventOf(0, 0)).notes[0]?.fingerSide,
    'below',
  )
})

test('^ and $ go to the first and the last measure, in any mode', () => {
  const last = keyed(ode(), '$')
  assert.deepEqual(last.selection, single(eventOf(15, 0)))
  assert.deepEqual(keyed(last, '^').selection, single(eventOf(0, 0)))
  const viewing = keyed(ode(), 'z', '$')
  assert.equal(viewing.mode.name, 'view')
  assert.deepEqual(viewing.selection, single(eventOf(15, 0)))
  // In Notes the cursor goes with it, and in Measures the measure is taken.
  const writing = keyed(ode(), 'n', '$')
  assert.deepEqual([writing.cursor.measure, writing.cursor.tick], [15, 0])
  assert.deepEqual(measuresOf(keyed(ode(), 'm', '$')), ['staff 0, measure 15'])
  assert.deepEqual(measuresOf(keyed(ode(), 'm', '$', '^')), [
    'staff 0, measure 0',
  ])
})

test('a measure that does not add up says how much of it is filled, where the cursor is', () => {
  const short = keyed(blank(2), 'n', 'g')
  const cut = {
    ...short,
    score: {
      ...short.score,
      parts: short.score.parts.map((part) => ({
        ...part,
        staves: part.staves.map((staff) => ({
          ...staff,
          measures: staff.measures.map((measure, index) =>
            index > 0
              ? measure
              : {
                  ...measure,
                  voices: measure.voices.map(({ events }) => ({
                    events: events.slice(0, 1),
                  })),
                },
          ),
        })),
      })),
    },
  }
  const said = 'Measure 1: 1 beat, not 4.'
  assert.equal(currentIssue(cut)?.says, said)
  assert.equal(currentIssue(select(toNormal(cut), eventOf(0, 0)))?.says, said)
  assert.equal(currentIssue(select(toNormal(cut), eventOf(1, 0))), undefined)
})

// The editor after a line is typed and Enter pressed.
function typedLine(editor: Editor, text: string): Editor {
  const { run } = readLine(text, editor)
  assert.ok(run?.command.edit, text)
  return run.command.edit(editor, run.answer)
}

test('tablature is shown and hidden by “tab” typed, and Shift+T is no key', () => {
  const shown = (editor: Editor) => partAt(editor.score, 0).showTab === true
  const start = guitar()
  assert.equal(shown(typedLine(start, 'tab')), !shown(start))
  assert.equal(shown(typedLine(typedLine(start, 'tab'), 'tab')), shown(start))
  assert.equal(commandFor(press('t', { shift: true }), at('normal')), undefined)
})

test('a title or a composer’s name too long for a file is refused where it is typed, with the reason', () => {
  const editor = piano()
  const TITLE = 'Title too long. At most 1,000 characters.'
  assert.equal(
    readLine(`title ${'a'.repeat(1000)}`, editor).run !== undefined,
    true,
  )
  assert.deepEqual(readLine(`title ${'a'.repeat(1001)}`, editor), {
    says: TITLE,
  })
  assert.deepEqual(readLine(`composer ${'b'.repeat(1001)}`, editor), {
    says: 'Composer too long. At most 1,000 characters.',
  })
  const rename = COMMANDS.find((command) => command.typed === 'title')
  const refused = rename?.edit?.(editor, 'a'.repeat(1001))
  assert.equal(refused?.score, editor.score)
  assert.equal(refused?.notice, TITLE)
})

test('text is written over and under the music, taken away by an empty answer, and refused where it is too long', () => {
  const start = piano()
  const over = typedLine(start, 'above In the keys of B♭ and B.')
  assert.equal(over.score.textAbove, 'In the keys of B♭ and B.')
  const both = typedLine(over, 'below Slowly.')
  assert.equal(both.score.textBelow, 'Slowly.')
  assert.equal(typedLine(both, 'above').score.textAbove, undefined)
  assert.equal(
    readLine('below Slowly.', both).says,
    'That is how it is already.',
  )
  const above = COMMANDS.find((command) => command.typed === 'above')
  const lines = above?.edit?.(start, 'One line.\nAnother.')
  assert.equal(lines?.score.textAbove, 'One line.\nAnother.')
  const refused = above?.edit?.(start, 'a'.repeat(5001))
  assert.equal(refused?.score, start.score)
  assert.equal(refused?.notice, 'Text too long. At most 5,000 characters.')
})

test('a line typed in Find runs the command its words name, and says which before Enter', () => {
  assert.equal(readLine('time 3/4', piano()).says, 'Time from here: 3/4')
  assert.equal(
    readLine('  Key   bb ', piano()).says,
    'Key from here: B♭ major, G minor',
  )
  assert.equal(
    readLine('key b', piano()).says,
    'Key from here: B major, G♯ minor',
  )
  assert.equal(readLine('clef bass', piano()).says, 'Clef from here: bass')
  assert.equal(readLine('tempo 72', piano()).says, 'Tempo here: 72')
  const slow = typedLine(piano(), 'tempo 72')
  assert.equal(readLine('tempo', slow).says, 'Remove the tempo here')
  assert.equal(typedLine(slow, 'tempo').score.measures[0]?.tempo, undefined)
  const start = select(piano(2), eventOf(1, 0))
  const waltz = typedLine(start, 'time 3/4')
  assert.deepEqual(
    waltz.score.measures.map(({ time }) => `${time.beats}/${time.beatType}`),
    ['4/4', '3/4'],
  )
  assert.equal(typedLine(start, 'key f#').score.measures[1]?.key.fifths, 6)
  assert.equal(typedLine(start, 'tempo 72').score.measures[1]?.tempo, 72)
  assert.equal(typedLine(start, 'title Für Elise').score.title, 'Für Elise')
  const named = typedLine(start, 'composer Clara Schumann')
  assert.equal(named.score.composer, 'Clara Schumann')
  assert.equal(typedLine(named, 'composer').score.composer, undefined)
  const fingered = typedLine(type(toggleNotes(piano()), 'C'), 'finger 2')
  assert.deepEqual(fingersAt(fingered, eventOf(0, 0)), ['2'])
})

// The clefs of a score's first staff: each measure's at its start, then its
// changes.
function clefsOf({ score }: Editor) {
  return score.parts[0]?.staves[0]?.measures.map((measure) => [
    measure.clef,
    ...(measure.clefChanges ?? []).map(({ at, clef }) => `${clef} at ${at}`),
  ])
}

// Two measures for a piano, the first with four quarter notes, in Normal.
function fourQuarters(): Editor {
  return toNormal(type(toggleNotes(piano(2)), 'C', 'D', 'E', 'F'))
}

test('a clef set with a note selected changes at that note, and with a measure selected at its barline', () => {
  const third = select(fourQuarters(), eventOf(0, 2))
  const atNote = typedLine(third, 'clef bass')
  assert.deepEqual(clefsOf(atNote), [['treble', 'bass at 13440'], ['bass']])
  assert.deepEqual(clefsOf(undo(atNote)), [['treble'], ['treble']])
  const atMeasure = typedLine(keyed(third, 'm'), 'clef bass')
  assert.deepEqual(clefsOf(atMeasure), [['bass'], ['bass']])
})

test('with both staves selected from the left hand, a clef is set on the left hand', () => {
  const lower = select(piano(2), { ...eventOf(1, 0), staff: 1 })
  const both = keyed(keyed(lower, 'm'), 'm')
  const set = typedLine(both, 'clef treble')
  assert.deepEqual(
    set.score.parts[0]?.staves.map(({ measures }) =>
      measures.map(({ clef }) => clef),
    ),
    [
      ['treble', 'treble'],
      ['bass', 'treble'],
    ],
  )
})

test('setting the clef from before a change removes it, and the clef already there is refused', () => {
  const changed = typedLine(select(fourQuarters(), eventOf(0, 2)), 'clef bass')
  assert.deepEqual(clefsOf(typedLine(changed, 'clef treble')), [
    ['treble'],
    ['treble'],
  ])
  const again = commandTitled('Clef from here: bass').edit(changed, '')
  assert.equal(again.score, changed.score)
  assert.equal(again.notice, 'This staff is in that clef here already.')
})

test('a click on a staff after a change of clef writes the pitch the new clef has there', () => {
  const changed = typedLine(select(fourQuarters(), eventOf(0, 2)), 'clef bass')
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const clicked = placeNote(
    placeNote(toggleNotes(changed), start, 4),
    { ...start, tick: 13440 },
    4,
  )
  assert.deepEqual(written(clicked.score, 0), [
    'B4:quarter',
    'D5:quarter',
    'D3:quarter',
    'F5:quarter',
  ])
})

test('the line takes a dynamic by its letters, and removes it when typed again', () => {
  const start = select(piano(), eventOf(0, 0))
  const dynamicOf = ({ score }: Editor) =>
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]?.dynamic
  const dynamics = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff']
  const struck = ['fp', 'sf', 'sfz', 'fz', 'rfz']
  for (const dynamic of [...dynamics, ...struck]) {
    assert.equal(dynamicOf(typedLine(start, dynamic)), dynamic)
  }
  const loud = typedLine(start, 'FF')
  assert.equal(dynamicOf(typedLine(loud, 'ff')), undefined)
})

test('no line, however far it is typed, can stop the app, whatever words are over the measure', () => {
  const lines = [
    ...['tempo 80', 'tempo Allegro', 'tempo Con moto', 'rit', 'accel.'],
    ...['a tempo', 'D.S. al Coda', 'to coda', 'segno', 'mf', 'finger 1 2'],
    ...['title A', 'composer B', 'key F#', 'time 3/4', 'clef bass'],
    `tempo ${'x'.repeat(70)}`,
  ]
  const marks = [
    { tempoWords: 'Moderately', tempo: 100 },
    { tempoWords: 'Con moto' },
    { tempoWords: 'rit.', tempo: 144 },
    { tempoWords: 'Allegro' },
    {},
  ]
  for (const mark of marks) {
    const editor = select(piano(), eventOf(0, 0))
    const marked = {
      ...editor,
      score: setMeasureMeta(editor.score, 0, mark),
    }
    for (const line of lines) {
      for (let end = 0; end <= line.length; end += 1) {
        const { says, run } = readLine(line.slice(0, end), marked)
        assert.notEqual(says, '')
        run?.command.edit?.(marked, run.answer)
      }
    }
  }
})

test('the tempo a score opens at is a number, or a word that has a speed and takes its place, and any other is refused', () => {
  const tempo = commandTitled('Tempo at the start')
  const slow = tempo.edit(piano(), '72')
  const quick = tempo.edit(slow, 'Allegro')
  assert.equal(quick.score.measures[0]?.tempo, undefined)
  assert.equal(quick.score.measures[0]?.tempoWords, 'Allegro')
  assert.equal(undo(quick).score, slow.score)
  for (const [typed, why] of [
    [
      'fast',
      '“fast” is no tempo. Type beats a minute, or a word such as Allegro.',
    ],
    ['', 'Type beats a minute, or a word such as Allegro.'],
    ['5000', 'A tempo is a number of beats a minute, from 1 to 1000.'],
  ] as const) {
    const refused = tempo.edit(slow, typed)
    assert.equal(refused.score, slow.score, typed)
    assert.equal(refused.notice, why)
  }
})

test('"tempo" alone removes the number and the words of the tempo here, by the line and by the list a finger has', () => {
  const numbered = typedLine(select(piano(), eventOf(0, 0)), 'tempo 100')
  const start = typedLine(numbered, 'tempo Moderately')
  assert.equal(start.score.measures[0]?.tempo, 100)
  assert.equal(start.score.measures[0]?.tempoWords, 'Moderately')
  assert.equal(readLine('tempo', start).says, 'Remove the tempo here')
  const listed = COMMANDS.find(({ title }) => title === 'Tempo here')
  for (const removed of [
    typedLine(start, 'tempo'),
    listed?.edit?.(start, ''),
  ]) {
    assert.ok(removed)
    assert.equal(removed.score.measures[0]?.tempo, undefined)
    assert.equal(removed.score.measures[0]?.tempoWords, undefined)
  }
})

test('the line takes tempo words after "tempo", and "rit", "accel", and "a tempo" alone', () => {
  const start = select(piano(2), eventOf(1, 0))
  const wordsOf = (text: string) =>
    typedLine(start, text).score.measures[1]?.tempoWords
  assert.equal(wordsOf('tempo Allegro'), 'Allegro')
  assert.equal(wordsOf('tempo Allegro  ma non troppo'), 'Allegro ma non troppo')
  assert.equal(wordsOf('rit'), 'rit.')
  assert.equal(wordsOf('accel.'), 'accel.')
  assert.equal(wordsOf('a tempo'), 'a tempo')
  // Typed again they are removed, as a dynamic or a jump is.
  const slowed = typedLine(start, 'rit')
  assert.equal(
    typedLine(slowed, 'rit').score.measures[1]?.tempoWords,
    undefined,
  )
  // Words that give no speed are kept, and what would give one is said.
  const plain = typedLine(start, 'tempo Moderately')
  assert.equal(plain.score.measures[1]?.tempoWords, 'Moderately')
  assert.equal(
    plain.notice,
    '“Moderately” sets no speed. Type one, as “tempo 72”.',
  )
  const numbered = typedLine(start, 'tempo 72')
  assert.equal(typedLine(numbered, 'tempo Moderately').notice, undefined)
  assert.equal(
    readLine(`tempo ${'x'.repeat(61)}`, start).says,
    'Tempo words are at most 60 letters long.',
  )
})

test('the line takes each jump and sign as it is said, with its dots or without', () => {
  const start = select(piano(2), eventOf(1, 0))
  const typedAs = (text: string) => {
    const { segno, coda, toCoda, fine, jump } =
      typedLine(start, text).score.measures[1] ?? {}
    return { segno, coda, toCoda, fine, jump }
  }
  const none = {
    segno: undefined,
    coda: undefined,
    toCoda: undefined,
    fine: undefined,
    jump: undefined,
  }
  assert.deepEqual(typedAs('segno'), { ...none, segno: true })
  assert.deepEqual(typedAs('coda'), { ...none, coda: true })
  assert.deepEqual(typedAs('to coda'), { ...none, toCoda: true })
  assert.deepEqual(typedAs('Fine'), { ...none, fine: true })
  assert.deepEqual(typedAs('dc'), { ...none, jump: 'dc' })
  assert.deepEqual(typedAs('D.C. al Fine'), { ...none, jump: 'dcAlFine' })
  assert.deepEqual(typedAs('dc al coda'), { ...none, jump: 'dcAlCoda' })
  assert.deepEqual(typedAs('ds'), { ...none, jump: 'ds' })
  assert.deepEqual(typedAs('ds al fine'), { ...none, jump: 'dsAlFine' })
  assert.deepEqual(typedAs('D.S. al Coda'), { ...none, jump: 'dsAlCoda' })
})

test('grace notes are typed by letter, each nearest the next, in the key unless a sign says', () => {
  // G major, where a typed F is F sharp.
  const written = type(toggleNotes(blank()), 'G')
  const note = select(keyed(written, 'Escape'), eventOf(0, 0))
  const one = typedLine(note, 'grace f')
  assert.deepEqual(eventAt(one.score, eventOf(0, 0)).grace, {
    pitches: [{ step: 'F', alter: 1, octave: 4 }],
    slashed: true,
  })
  const several = typedLine(note, 'appoggiatura B fn a6 slur')
  assert.deepEqual(eventAt(several.score, eventOf(0, 0)).grace, {
    pitches: [
      { step: 'B', alter: 0, octave: 6 },
      { step: 'F', alter: 0, octave: 6 },
      { step: 'A', alter: 0, octave: 6 },
    ],
    slurred: true,
  })
  assert.equal(graceTyped(several, 'plain'), 'b6 fn6 a6 slur')
  assert.equal(graceTyped(several, 'slashed'), '')
  assert.equal(undo(several).score, note.score)
  const gone = typedLine(several, 'appoggiatura')
  assert.equal(eventAt(gone.score, eventOf(0, 0)).grace, undefined)
})

test('an ornament is typed by its name, takes a wavy line and an accidental, and goes when it is typed again', () => {
  const written = type(toggleNotes(blank()), 'G')
  const note = select(keyed(written, 'Escape'), eventOf(0, 0))
  const ornamentOf = (editor: Editor) =>
    eventAt(editor.score, eventOf(0, 0)).ornament
  const trilled = typedLine(note, 'trill')
  assert.deepEqual(ornamentOf(trilled), { kind: 'trill' })
  const lined = typedLine(typedLine(trilled, 'wavy'), 'ornament b')
  assert.deepEqual(ornamentOf(lined), { kind: 'trill', alter: -1, line: true })
  assert.deepEqual(
    ornamentOf(typedLine(typedLine(lined, 'wavy'), 'ornament')),
    {
      kind: 'trill',
    },
  )
  assert.deepEqual(ornamentOf(typedLine(lined, 'Inverted Mordent')), {
    kind: 'invertedMordent',
  })
  assert.equal(ornamentOf(typedLine(lined, 'trill')), undefined)
  assert.equal(undo(trilled).score, note.score)
})

test('an ornament that cannot be written says why, and changes nothing', () => {
  const written = keyed(type(toggleNotes(blank()), 'G'), '0')
  const said = (editor: Editor, text: string) => readLine(text, editor).says
  const rest = select(keyed(written, 'Escape'), eventOf(0, 1))
  assert.equal(said(rest, 'turn'), 'An ornament goes on a note.')
  const note = select(rest, eventOf(0, 0))
  assert.equal(said(note, 'wavy'), 'A wavy line goes after a trill.')
  assert.equal(
    said(note, 'ornament #'),
    'The selected notes have no ornament for a sign.',
  )
  assert.equal(
    said(typedLine(note, 'turn'), 'ornament x'),
    'A sign is “#”, “b”, or “n”.',
  )
})

test('grace notes that cannot be written say why, and change nothing', () => {
  const written = type(toggleNotes(blank()), 'G')
  const note = select(keyed(written, 'Escape'), eventOf(0, 0))
  const said = (editor: Editor, text: string) => readLine(text, editor).says
  assert.equal(
    said(note, 'grace h'),
    'A grace note is a letter, as “d”, “f#”, or “bb4”.',
  )
  assert.equal(said(note, 'grace'), 'This note has no grace notes.')
  assert.equal(
    said(note, 'grace c d e f g a b c d'),
    'At most 8 grace notes before a note.',
  )
  const rest = select(note, eventOf(0, 1))
  assert.equal(said(rest, 'grace d'), 'Grace notes go before a note.')
  assert.equal(
    said(keyed(note, 'm'), 'grace d'),
    'Grace notes go on one note: select it in Edit.',
  )
})

test('a jump that cannot be followed is said once, where it is made', () => {
  const start = select(piano(2), eventOf(1, 0))
  const lost = typedLine(start, 'ds')
  assert.equal(
    lost.notice,
    'Played straight through: the D.S. has no segno before it.',
  )
  // The next change that leaves it so does not say it again.
  assert.equal(typedLine(lost, 'tempo 72').notice, undefined)
  const found = typedLine(select(lost, eventOf(0, 0)), 'segno')
  assert.equal(found.notice, undefined)
})

test('how the lines break is chosen while viewing and is no step for Undo', () => {
  const start = setEditing(piano(8), false)
  const fours = typedLine(start, 'lines 4')
  assert.equal(fours.score.lines, 4)
  assert.equal(fours.past.length, 0)
  const says = (editor: Editor, text: string) => readLine(text, editor).says
  assert.equal(says(fours, 'lines 4'), 'That is how it is already.')
  assert.equal(
    says(fours, 'lines printed'),
    'This score has no line breaks of its own.',
  )
})

test('a line break is put at the first selected measure and taken off again', () => {
  const start = select(piano(8), eventOf(2, 0))
  const broken = typedLine(start, 'break')
  assert.equal(broken.score.measures[2]?.starts, 'line')
  assert.equal(typedLine(broken, 'break').score.measures[2]?.starts, undefined)
  assert.equal(undo(broken).score.measures[2]?.starts, undefined)
  assert.equal(
    readLine('break', piano(8)).says,
    'The first measure starts a line.',
  )
})

test('a line break put where the printed lines are not shown shows them again, and says so', () => {
  const printed = typedLine(select(piano(8), eventOf(2, 0)), 'break')
  const fours = typedLine(printed, 'lines 4')
  const added = typedLine(select(fours, eventOf(5, 0)), 'break')
  assert.equal(added.score.lines, undefined)
  assert.equal(added.notice, 'The lines break as printed again.')
})

test('a line that names nothing says what the line takes', () => {
  assert.deepEqual(readLine('', piano()), {
    says: 'A mark, a key, a tempo, or anything else.',
  })
  assert.deepEqual(readLine('time 7/8', piano()), {
    says: 'After “time” comes one of 2/4, 3/4, 4/4, 5/4, 6/4, 2/2, 3/8, 6/8, 9/8, 12/8.',
  })
  assert.deepEqual(readLine('clef', piano()), {
    says: 'After “clef” comes one of treble, bass, guitar, soprano.',
  })
  assert.deepEqual(readLine('barre', piano()), {
    says: 'Nothing is called “barre”.',
  })
})

test('a line that would do something else than it says is refused before Enter, in words', () => {
  const start = typedLine(type(toggleNotes(piano()), 'C'), 'tempo 90')
  const says = (text: string) => {
    const line = readLine(text, start)
    assert.equal(line.run, undefined, text)
    return line.says
  }
  const tempo = 'A tempo is a number of beats a minute, from 1 to 1000.'
  for (const typed of ['72bpm', '7/2', '0', '1e9', '-5', '1001', '72 80']) {
    assert.equal(says(`tempo ${typed}`), tempo)
  }
  assert.equal(says('title'), 'A score needs a title.')
  assert.equal(says('finger 9'), 'A piano finger is 1 to 5.')
  assert.equal(says('finger 1 2'), 'There are more fingers than notes here.')
  assert.equal(says('finger'), 'That is how it is already.')
  assert.equal(says('key C'), 'That is how it is already.')
  assert.equal(says('time 4/4'), 'That is how it is already.')
  assert.match(says('time 3/4 now'), /^After “time” comes one of 2\/4/)
  assert.match(says('clef basso'), /^After “clef” comes one of treble/)
  assert.equal(
    readLine('tempo', piano()).says,
    'No tempo is set in this measure.',
  )
})

test('a tempo is bounded in the beat of its measure', () => {
  // In 2/2 a beat is two quarters, and a score holds a thousand a minute.
  const cut = typedLine(piano(), 'time 2/2')
  assert.equal(typedLine(cut, 'tempo 500').score.measures[0]?.tempo, 1000)
  assert.equal(
    readLine('tempo 501', cut).says,
    'A tempo is a number of beats a minute, from 1 to 500.',
  )
})

test('nothing is typed two ways', () => {
  const typed = COMMANDS.flatMap((command) => command.typed ?? [])
  assert.deepEqual(
    typed.filter((name, index) => typed.indexOf(name) !== index),
    [],
  )
})

test('< and > put a hairpin over the selected notes and Shift+P the pedal, in Normal and Measures, and remove it when pressed again', () => {
  const written = toNormal(type(toggleNotes(piano()), 'C', 'D', 'E', 'F'))
  const marksOf = ({ score }: Editor) =>
    (score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []).map(
      ({ hairpinStart, hairpinEnd, pedalStart, pedalEnd }) =>
        [
          hairpinStart,
          hairpinEnd && 'hairpin ends',
          pedalStart && 'pedal',
          pedalEnd && 'pedal ends',
        ]
          .filter(Boolean)
          .join(', '),
    )
  const three = keyed(
    select(written, eventOf(0, 0)),
    'Shift+ArrowRight',
    'Shift+ArrowRight',
  )
  assert.deepEqual(marksOf(keyed(three, '<')), [
    'crescendo',
    '',
    'hairpin ends',
    '',
  ])
  assert.deepEqual(marksOf(keyed(three, '>', 'Shift+P')), [
    'diminuendo, pedal',
    '',
    'hairpin ends, pedal ends',
    '',
  ])
  assert.deepEqual(marksOf(keyed(three, '<', 'Shift+P', '<', 'Shift+P')), [
    '',
    '',
    '',
    '',
  ])
  const measure = keyed(written, 'm')
  assert.deepEqual(marksOf(keyed(measure, '>', 'Shift+P')), [
    'diminuendo, pedal',
    '',
    '',
    'hairpin ends, pedal ends',
  ])
  assert.deepEqual(marksOf(keyed(measure, '>', 'Shift+P', '>', 'Shift+P')), [
    '',
    '',
    '',
    '',
  ])
  // Only a piano has a pedal, and the key says so on another staff.
  const tune = melody()
  const recorder = keyed(tune, 'Shift+P')
  assert.equal(recorder.score, tune.score)
  assert.equal(
    recorder.notice,
    'Not in Edit: Shift+P is “Pedal” in Edit or Measures on a piano staff.',
  )
})

test('the keys of the hairpins and the pedal do nothing in the other modes, and say where they work', () => {
  const written = toNormal(type(toggleNotes(piano()), 'C', 'D', 'E', 'F'))
  const start = select(written, eventOf(0, 0))
  const refused = (way: string, key: string) => {
    const there = keyed(start, way)
    const after = keyed(there, key)
    assert.equal(after.score, there.score)
    return after.notice
  }
  const inBoth = 'in Edit or Measures'
  assert.equal(refused('n', '<'), `Not in Notes: < is “Crescendo” ${inBoth}.`)
  assert.equal(
    refused('#', '>'),
    `Not in Fingers: > is “Diminuendo” ${inBoth}.`,
  )
  for (const [way, mode] of [
    ['n', 'Notes'],
    ['#', 'Fingers'],
  ] as const) {
    assert.equal(
      refused(way, 'Shift+P'),
      `Not in ${mode}: Shift+P is “Pedal” ${inBoth} on a piano staff.`,
    )
  }
  for (const key of ['<', '>', 'Shift+P'])
    assert.equal(refused('z', key), 'Viewing. E to edit.')
  // A hairpin says something of notes, and a rest has none.
  const resting = select(piano(), eventOf(0, 0))
  assert.equal(keyed(resting, '<').score, resting.score)
  assert.equal(keyed(resting, '<').notice, 'A hairpin needs a note to go with.')
})

test('both staves selected get one hairpin, on the upper, and one pedal, on the lower, and the same keys remove them', () => {
  const written = toNormal(type(toggleNotes(piano()), 'C', 'D', 'E', 'F'))
  const both = keyed(written, 'm', 'm')
  const marksOf = ({ score }: Editor) =>
    score.parts[0]?.staves.map(({ measures }) =>
      (measures[0]?.voices[0]?.events ?? []).map((event) =>
        (['hairpinStart', 'hairpinEnd', 'pedalStart', 'pedalEnd'] as const)
          .filter((field) => event[field])
          .join(),
      ),
    )
  const marked = keyed(both, '<', 'Shift+P')
  assert.deepEqual(marksOf(marked), [
    ['hairpinStart', '', '', 'hairpinEnd'],
    ['pedalStart,pedalEnd'],
  ])
  const none = [['', '', '', ''], ['']]
  assert.deepEqual(marksOf(keyed(marked, '<', 'Shift+P')), none)
  // The one pedal comes off from the staff that has it not, too.
  assert.deepEqual(
    marksOf(keyed(written, 'm', 'Shift+P', 'j', 'Shift+P')),
    none,
  )
})

// A piano's octave lines, staff by staff, each with the quarter of its
// measure it runs from and up to, counted from 0: '8va 0:0-0:3'.
function octaveLinesOf({ score }: Editor): string[][] {
  return (score.parts[0]?.staves ?? []).map((staff) =>
    (staff.octaveLines ?? []).map(
      ({ kind, from, to }) =>
        `${kind} ${from.measure}:${from.tick / 6720}-` +
        `${to.measure}:${to.tick / 6720}`,
    ),
  )
}

// A piano in Normal with four quarter notes in each hand, the left hand's
// far under its staff, and the right hand's first note selected.
function twoHands(): Editor {
  const written = toNormal(type(toggleNotes(piano()), 'C', 'D', 'E', 'F'))
  const low = ['B', 'D', 'F', 'B'].map((step, index) => ({
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: [{ step: step as Step, alter: 0 as const, octave: index ? 1 : 0 }],
  }))
  const lower = { part: 0, staff: 1, measure: 0, voice: 0, tick: 0 }
  const score = writeEvents(written.score, lower, low).score
  return select({ ...written, score }, eventOf(0, 0))
}

test('“8va” typed puts an 8va over the selected notes and “8vb” an 8vb under them, in Normal and Measures, and the same again takes the line off', () => {
  const three = keyed(twoHands(), 'Shift+ArrowRight', 'Shift+ArrowRight')
  const said = (editor: Editor, ...lines: string[]) =>
    lines.reduce(typedLine, editor)
  assert.deepEqual(octaveLinesOf(said(three, '8va')), [['8va 0:0-0:3'], []])
  assert.deepEqual(octaveLinesOf(said(three, '8vb')), [['8vb 0:0-0:3'], []])
  assert.deepEqual(octaveLinesOf(said(three, '8va', '8vb')), [
    ['8vb 0:0-0:3'],
    [],
  ])
  assert.deepEqual(said(three, '8va', '8va').score, three.score)
  assert.deepEqual(said(three, '8vb', '8vb').score, three.score)
  const measure = keyed(twoHands(), 'm')
  assert.deepEqual(octaveLinesOf(said(measure, '8va')), [['8va 0:0-1:0'], []])
  assert.deepEqual(said(measure, '8va', '8va').score, measure.score)
  assert.deepEqual(octaveLinesOf(said(keyed(measure, 'j'), '8vb')), [
    [],
    ['8vb 0:0-1:0'],
  ])
  // Each line is one step to undo.
  assert.deepEqual(undo(said(three, '8va')).score, three.score)
})

test('no key puts an octave line: 8 and 9 are plain digits beside the lengths, and change nothing', () => {
  const three = keyed(twoHands(), 'Shift+ArrowRight', 'Shift+ArrowRight')
  for (const key of ['8', '9']) {
    const after = keyed(three, key)
    assert.equal(after.score, three.score)
    assert.equal(after.notice, `${key} does nothing in Edit.`)
  }
  for (const said of ['8va', '8vb', '15ma', '15mb']) {
    assert.equal(readLine(said, three).run?.command.key, undefined)
  }
})

test('a click under an 8va writes the note an octave over the place clicked, where it is then drawn', () => {
  const lined = keyed(typedLine(keyed(twoHands(), 'm'), '8va'), 'Escape', 'n')
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  // The bottom line of a treble staff is E4, 8 half spaces under its top.
  const clicked = placeNote(lined, start, 8)
  assert.deepEqual(eventAt(clicked.score, eventOf(0, 0)).notes, [
    { step: 'E', alter: 0, octave: 5 },
  ])
  const off = placeNote(keyed(twoHands(), 'n'), start, 8)
  assert.deepEqual(eventAt(off.score, eventOf(0, 0)).notes, [
    { step: 'E', alter: 0, octave: 4 },
  ])
})

test('an edit that would put a note under octave 0 is not made, and says so', () => {
  const lower = { part: 0, staff: 1, measure: 0, voice: 0, tick: 0 }
  const first = { ...eventOf(0, 0), staff: 1 }
  const low = 'No lower than octave 0.'
  // The left hand starts on B0. Under a 15mb, a click six half spaces under
  // the bass staff's bottom line is for an A two octaves under A1.
  const lined = typedLine(keyed(select(twoHands(), first), 'm'), '15mb')
  assert.deepEqual(octaveLinesOf(lined), [[], ['15mb 0:0-1:0']])
  const clicked = placeNote(keyed(lined, 'Escape', 'n'), lower, 14)
  assert.equal(clicked.score, lined.score)
  assert.equal(clicked.notice, low)
  // A step down from B0 is A0, a piano's lowest note. The range of the
  // instrument refuses an octave down from there, and any more steps.
  const stepped = keyed(select(twoHands(), first), 'ArrowDown')
  assert.deepEqual(eventAt(stepped.score, first).notes, [
    { step: 'A', alter: 0, octave: 0 },
  ])
  const octave = keyed(stepped, 'Ctrl+ArrowDown')
  assert.equal(octave.score, stepped.score)
  assert.equal(octave.notice, 'A piano has no note that low.')
  const steps = keyed(stepped, ...Array<string>(6).fill('ArrowDown'))
  assert.equal(steps.notice, 'A piano has no note that low.')
  assert.equal(steps.score, stepped.score)
})

test('a click after a clef change under an 8va is read by the new clef, an octave up', () => {
  const lined = keyed(typedLine(keyed(twoHands(), 'm'), '8va'), 'Escape')
  const changed = typedLine(select(lined, eventOf(0, 2)), 'clef bass')
  const third = { part: 0, staff: 0, measure: 0, voice: 0, tick: 13440 }
  // The bottom line of a bass staff is G2.
  const clicked = placeNote(keyed(changed, 'n'), third, 8)
  assert.deepEqual(eventAt(clicked.score, eventOf(0, 2)).notes, [
    { step: 'G', alter: 0, octave: 3 },
  ])
})

test('a note added on a rest under an 8va is written in the middle of the staff, and sounds an octave over it', () => {
  const lined = keyed(typedLine(keyed(twoHands(), 'm'), '8va'), 'Escape')
  const rested = keyed(select(lined, eventOf(0, 1)), 'Backspace')
  const added = addAbove(select(rested, eventOf(0, 1)))
  assert.deepEqual(eventAt(added.score, eventOf(0, 1)).notes, [
    { step: 'B', alter: 0, octave: 5 },
  ])
})

test('one picked note of a chord under an octave line is copied alone, with its line', () => {
  const lined = typedLine(select(editingOde(), LEFT_HAND), '8vb')
  const taken = copy(pick(lined, LEFT_HAND, 1))
  const there = { ...LEFT_HAND, measure: 2 }
  const pasted = paste(select(taken, there))
  assert.deepEqual(eventAt(pasted.score, there).notes, [
    { step: 'E', alter: 0, octave: 3 },
  ])
  assert.deepEqual(octaveLinesOf(pasted), [[], ['8vb 0:0-1:0', '8vb 2:0-3:0']])
})

test('a pasted passage has the octave lines it was copied with, cut to what was copied', () => {
  const typed = type(toggleNotes(piano(3)), 'C', 'D', 'E', 'F')
  const start = select(toNormal(typed), eventOf(0, 0))
  const three = keyed(start, 'Shift+ArrowRight', 'Shift+ArrowRight')
  const lined = keyed(typedLine(three, '8va'), 'Escape')
  assert.deepEqual(octaveLinesOf(lined), [['8va 0:0-0:3'], []])
  // A whole measure takes its line with it.
  const measure = paste(measuresTaken(copy(measuresTaken(lined, 1)), 2))
  assert.deepEqual(octaveLinesOf(measure), [['8va 0:0-0:3', '8va 1:0-1:3'], []])
  assert.deepEqual(written(measure.score, 1), written(lined.score, 0))
  // Of the second note to the fourth, the first two were under the line.
  const run = copy(
    keyed(select(lined, eventOf(0, 1)), 'Shift+ArrowRight', 'Shift+ArrowRight'),
  )
  const pasted = paste(select(run, eventOf(2, 0)))
  assert.deepEqual(octaveLinesOf(pasted), [['8va 0:0-0:3', '8va 2:0-2:2'], []])
  // The fourth note alone was under none. It sounds as it did where it
  // lands, under the line that is there.
  const fourth = copy(select(lined, eventOf(0, 3)))
  const under = paste(select(fourth, eventOf(0, 1)))
  assert.deepEqual(octaveLinesOf(under), [['8va 0:0-0:3'], []])
  assert.deepEqual(written(under.score, 0), [
    'C5:quarter',
    'F5:quarter',
    'E5:quarter',
    'F5:quarter',
  ])
})

test('a note tied on in Notes from the last one under an 8va is under it too', () => {
  const two = toNormal(type(toggleNotes(piano()), 'C', 'D'))
  const lined = typedLine(select(two, eventOf(0, 1)), '8va')
  assert.deepEqual(octaveLinesOf(lined), [['8va 0:1-0:2'], []])
  const after = { part: 0, staff: 0, measure: 0, voice: 0, tick: 13440 }
  const tied = tie({ ...toggleNotes(lined), cursor: after })
  assert.deepEqual(written(tied.score, 0).slice(0, 3), [
    'C5:quarter',
    'D5:quarter~',
    'D5:quarter',
  ])
  assert.deepEqual(octaveLinesOf(tied), [['8va 0:1-0:3'], []])
})

test('on one note under a line its own word takes the whole line off, and on some of its notes takes those out from under it', () => {
  const lined = keyed(typedLine(keyed(twoHands(), 'm'), '8va'), 'Escape')
  const one = select(lined, eventOf(0, 2))
  assert.deepEqual(octaveLinesOf(typedLine(one, '8va')), [[], []])
  assert.deepEqual(
    octaveLinesOf(typedLine(keyed(one, 'Shift+ArrowRight'), '8va')),
    [['8va 0:0-0:2'], []],
  )
  // Another kind puts its own line over the one note.
  assert.deepEqual(octaveLinesOf(typedLine(one, '8vb')), [
    ['8va 0:0-0:2', '8vb 0:2-0:3', '8va 0:3-1:0'],
    [],
  ])
})

test('an octave line refuses both staves at once and a rest under no line, in words', () => {
  const both = keyed(twoHands(), 'm', 'm')
  for (const said of ['8va', '8vb']) {
    assert.deepEqual(readLine(said, both), {
      says: 'An octave line is for one staff. M selects one.',
    })
  }
  const resting = select(piano(), eventOf(0, 0))
  assert.deepEqual(readLine('8va', resting), {
    says: 'An octave line needs a note to go over.',
  })
})

test('rests under a line come out from under it with the line’s own word, and a rest alone takes the whole line off', () => {
  const lined = keyed(typedLine(keyed(twoHands(), 'm'), '8va'), 'Escape')
  // The second and third notes are deleted, and are rests under the line.
  const rested = keyed(
    select(lined, eventOf(0, 1)),
    'Shift+ArrowRight',
    'Backspace',
  )
  assert.deepEqual(octaveLinesOf(rested), [['8va 0:0-1:0'], []])
  const rests = keyed(select(rested, eventOf(0, 1)), 'Shift+ArrowRight')
  assert.deepEqual(octaveLinesOf(typedLine(rests, '8va')), [
    ['8va 0:0-0:1', '8va 0:3-1:0'],
    [],
  ])
  // Under another kind's line they are refused, as under none.
  assert.deepEqual(readLine('8vb', rests), {
    says: 'An octave line needs a note to go over.',
  })
  const one = select(rested, eventOf(0, 2))
  assert.deepEqual(octaveLinesOf(typedLine(one, '8va')), [[], []])
})

test('an edit that leaves no note under an octave line takes the line off and says so, and one that leaves some holds the line to them', () => {
  const second = select(twoHands(), eventOf(0, 1))
  const one = typedLine(second, '8va')
  assert.deepEqual(octaveLinesOf(one), [['8va 0:1-0:2'], []])
  const half = {
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'C' as const, alter: 0 as const, octave: 5 }],
  }
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  // A half note written over the first two quarters starts before the line.
  const across = (editor: Editor) =>
    apply(editor, (score) => writeEvents(score, start, [half]).score)
  assert.deepEqual(octaveLinesOf(across(one)), [[], []])
  assert.equal(across(one).notice, 'An octave line left empty was removed.')
  assert.deepEqual(octaveLinesOf(undo(across(one))), [['8va 0:1-0:2'], []])
  const two = typedLine(keyed(second, 'Shift+ArrowRight'), '8va')
  assert.deepEqual(octaveLinesOf(two), [['8va 0:1-0:3'], []])
  assert.deepEqual(octaveLinesOf(across(two)), [['8va 0:2-0:3'], []])
  assert.equal(across(two).notice, undefined)
  // Its notes deleted, a line has nothing to be over.
  const deleted = keyed(two, 'Backspace')
  assert.deepEqual(octaveLinesOf(deleted), [[], []])
  assert.equal(deleted.notice, 'An octave line left empty was removed.')
})

test('the Find line takes 8va, 8vb, 15ma, and 15mb, and says which line before Enter', () => {
  const three = keyed(twoHands(), 'Shift+ArrowRight', 'Shift+ArrowRight')
  assert.deepEqual(
    ['8va', '8vb', '15ma', '15mb'].map((said) =>
      octaveLinesOf(typedLine(three, said)),
    ),
    [
      [['8va 0:0-0:3'], []],
      [['8vb 0:0-0:3'], []],
      [['15ma 0:0-0:3'], []],
      [['15mb 0:0-0:3'], []],
    ],
  )
  assert.equal(readLine('15MA', three).says, '15ma')
  assert.deepEqual(
    typedLine(typedLine(three, '15mb'), '15mb').score,
    three.score,
  )
})

test('“Fewer ledger lines here” puts the staff of the selected note under the lines it needs, says which, and is undone in one step', () => {
  const { edit, key } = commandTitled('Fewer ledger lines here')
  assert.equal(key, undefined)
  const lower = { ...eventOf(0, 1), staff: 1 }
  const start = select(twoHands(), lower)
  const fewer = edit(start, '')
  assert.deepEqual(octaveLinesOf(fewer), [[], ['8vb 0:0-1:0']])
  assert.equal(fewer.notice, 'Now under an octave line: 8vb in measure 1.')
  assert.deepEqual(undo(fewer).score, start.score)
  // A second time there is nothing left for it to do.
  const again = edit(fewer, '')
  assert.equal(again.score, fewer.score)
  assert.equal(
    again.notice,
    'No notes on this staff need an octave line. “:8va” puts one.',
  )
})

test('“Fewer ledger lines here” puts no 8vb under a treble staff, and says what suits its low notes', () => {
  const { edit } = commandTitled('Fewer ledger lines here')
  const chord = {
    duration: { base: 'quarter' as const, dots: 0 as const },
    notes: ['D', 'F', 'A'].map((step) => ({
      step: step as Step,
      alter: 0 as const,
      octave: 3,
    })),
  }
  const upper = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  const low = apply(
    twoHands(),
    (score) => writeEvents(score, upper, [chord, chord, chord, chord]).score,
  )
  const unsuited = 'No 8vb on a treble staff: try a bass clef.'
  const right = edit(low, '')
  assert.equal(right.score, low.score)
  assert.equal(right.notice, unsuited)
  // With both staves the left hand gets its line, and the same is said.
  const both = edit(keyed(low, 'm', 'm'), '')
  assert.deepEqual(octaveLinesOf(both), [[], ['8vb 0:0-1:0']])
  assert.equal(
    both.notice,
    `Now under an octave line: 8vb in measure 1. ${unsuited}`,
  )
  // The Find line still puts any line anywhere.
  assert.deepEqual(octaveLinesOf(typedLine(keyed(low, 'm'), '8vb')), [
    ['8vb 0:0-1:0'],
    [],
  ])
})

test('“Fewer ledger lines here” looks at the selected notes only, and in Measures at every selected staff', () => {
  const { edit } = commandTitled('Fewer ledger lines here')
  const lower = { ...eventOf(0, 0), staff: 1 }
  const two = keyed(select(twoHands(), lower), 'Shift+ArrowRight')
  const few = edit(two, '')
  assert.equal(few.score, two.score)
  assert.equal(
    few.notice,
    'No notes in the selection need an octave line. “:8va” puts one.',
  )
  const both = edit(keyed(twoHands(), 'm', 'm'), '')
  assert.deepEqual(octaveLinesOf(both), [[], ['8vb 0:0-1:0']])
  assert.deepEqual(octaveLinesOf(undo(both)), [[], []])
})

test('an edit that leaves a jump with nowhere to go says so', () => {
  let editor = select(piano(4), eventOf(1, 0))
  editor = typedLine(typedLine(editor, 'to coda'), 'dc al coda')
  editor = typedLine(select(editor, eventOf(3, 0)), 'coda')
  assert.equal(editor.notice, undefined)
  assert.equal(
    keyed(editor, 'm', 'Ctrl+Backspace').notice,
    'Played straight through: the To Coda has no coda sign after it.',
  )
})

// The accompaniment in Normal, with the first rest of its right hand
// selected.
function accompanied(): Editor {
  return setEditing(openScore(accompaniment()), true)
}

// Each voice of a measure of a staff as 'r:quarter C3+E3+G3:half', with a
// rest that is not printed in parentheses.
function voicesAt(editor: Editor, staff: number, measure: number): string[] {
  const { voices } = staffMeasureAt(editor.score, { part: 0, staff, measure })
  return voices.map(({ events }) =>
    events
      .map((event) => {
        const names =
          event.notes.map((n) => `${n.step}${n.octave}`).join('+') || 'r'
        const { base, dots } = event.duration
        const one = `${names}:${base}${'.'.repeat(dots)}`
        return event.hidden ? `(${one})` : one
      })
      .join(' '),
  )
}

test('Delete on a rest after a note holds the note through it, and one undo brings it back', () => {
  const held = keyed(accompanied(), 'j', 'l', 'Backspace')
  assert.deepEqual(voicesAt(held, 1, 0), ['C1:half G1:quarter r:quarter'])
  assert.equal(held.notice, 'The note lasts through the rest now.')
  assert.deepEqual(keyed(held, 'u').score, accompaniment())
})

test('Delete pressed again after a rest is gone leaves the note it was given to, until that is selected', () => {
  const held = keyed(accompanied(), 'j', 'l', 'Backspace')
  const again = keyed(held, 'Backspace', 'Backspace')
  assert.equal(again.score, held.score)
  assert.equal(
    again.notice,
    'Already gone. Click the note, or go off it and back.',
  )
  const chosen = keyed(again, 'l', 'h', 'Backspace')
  assert.deepEqual(voicesAt(chosen, 1, 0), ['r:half G1:quarter r:quarter'])
})

test('Delete on a rest that cannot go changes nothing and says what to do instead', () => {
  const leading = keyed(accompanied(), ']')
  const refused = keyed(leading, 'Backspace')
  assert.equal(refused.score, leading.score)
  assert.equal(
    refused.notice,
    'No note before it to hold. Type a note over it in Notes.',
  )
  const empty = blank()
  const kept = keyed(empty, 'Backspace')
  assert.equal(kept.score, empty.score)
  assert.equal(kept.notice, 'The measure has only rests. Delete the measure.')
})

test('Delete on several rests takes out those that can go, and says how many stay and why', () => {
  const typed = toNormal(type(toggleNotes(blank()), 'G'))
  assert.deepEqual(written(typed.score, 0), [
    'G4:quarter',
    'r:quarter',
    'r:half',
  ])
  const rests = keyed(
    select(typed, eventOf(0, 1)),
    'Shift+ArrowRight',
    'Shift+ArrowRight',
  )
  const held = keyed(rests, 'Backspace')
  assert.deepEqual(written(held.score, 0), ['G4:whole'])
  assert.deepEqual(written(held.score, 1), ['r:whole'])
  assert.equal(
    held.notice,
    'The notes last through 2 rests now. 1 rest stays: its measure has ' +
      'nothing else.',
  )
})

test('Delete on a rest of a second voice stops printing it, and a voice left with rests only is gone', () => {
  const second = { part: 0, staff: 0, measure: 31, voice: 1 }
  const before = select(accompanied(), { ...second, event: 0 })
  assert.deepEqual(voicesAt(before, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    'r:quarter B2+D3+G3:quarter r:half',
  ])
  const unprinted = keyed(before, 'Backspace')
  assert.deepEqual(voicesAt(unprinted, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    '(r:quarter) B2+D3+G3:quarter r:half',
  ])
  assert.equal(unprinted.notice, 'The rest is no longer printed.')
  // What can't be seen can't be selected, so the note after it is, and going
  // back goes on to the second voice's last note before it.
  assert.deepEqual(unprinted.selection?.head, { ...second, event: 1 })
  assert.deepEqual(keyed(unprinted, 'h').selection?.head, {
    ...second,
    measure: 0,
    event: 3,
  })
  assert.equal(keyed(unprinted, 'Backspace').score, unprinted.score)
  const shorter = keyed(select(unprinted, { ...second, event: 2 }), 'Backspace')
  assert.deepEqual(voicesAt(shorter, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    '(r:quarter) B2+D3+G3:quarter',
  ])
  assert.equal(currentIssue(shorter), undefined)
  // The chord becomes a rest, and that rest deleted leaves no second voice.
  const gone = keyed(
    select(shorter, { ...second, event: 1 }),
    'Backspace',
    'Backspace',
  )
  assert.deepEqual(voicesAt(gone, 0, 31), [
    'r:half r:quarter D3+G3+B3:quarter',
    '',
  ])
})

test('Ctrl+A selects every measure on both staves, and Shift+R holds every note through its rests in one undo step', () => {
  const all = keyed(accompanied(), 'Ctrl+A')
  assert.deepEqual(all.mode, { name: 'measures', staves: 'part' })
  assert.equal(selectedMeasures(all).length, 74)
  const held = keyed(all, 'Shift+R')
  assert.deepEqual(voicesAt(held, 0, 1), [
    'r:quarter C3+E3+A3:half E3+A3+C4:quarter',
  ])
  assert.deepEqual(voicesAt(held, 1, 1), ['A0:half E1:half'])
  // The melody and the quarters under it have no rests, and stay.
  assert.deepEqual(voicesAt(held, 0, 20), voicesAt(all, 0, 20))
  assert.deepEqual(voicesAt(held, 1, 20), [
    'C1:quarter G1:quarter C1:quarter G1:quarter',
  ])
  assert.equal(selectedMeasures(held).length, 74)
  assert.deepEqual(keyed(held, 'u').score, accompaniment())
})

test('Shift+R holds the notes of the selected measures of one staff only, and Shift+X cuts them back', () => {
  const held = keyed(accompanied(), 'j', 'm', '}', '}', 'Shift+R')
  assert.deepEqual(voicesAt(held, 1, 0), ['C1:half G1:half'])
  assert.deepEqual(voicesAt(held, 1, 2), ['F1:half C2:half'])
  assert.deepEqual(voicesAt(held, 1, 3), [
    'G1:quarter r:quarter D2:quarter r:quarter',
  ])
  assert.deepEqual(voicesAt(held, 0, 1), [
    'r:quarter C3+E3+A3:quarter r:quarter E3+A3+C4:quarter',
  ])
  assert.deepEqual(keyed(held, 'Shift+X').score, accompaniment())
})

test('Shift+X says which marks to the next note went with the half it cut off', () => {
  const written = type(toggleNotes(blank()), 'G', 'A', 'B')
  const note = select(keyed(written, 'Escape'), eventOf(0, 1))
  const marked = typedLine(note, 'glissando')
  assert.equal(
    keyed(marked, 'Shift+X').notice,
    'Removed with them: 1 glissando.',
  )
})

test('Shift+R and Shift+X on notes they cannot change say why', () => {
  const tied = { part: 0, staff: 0, measure: 20, voice: 0, event: 6 }
  const onTied = select(accompanied(), tied)
  const unheld = keyed(onTied, 'Shift+R')
  assert.equal(unheld.score, onTied.score)
  assert.equal(unheld.notice, 'No rest follows a selected note.')
  const uncut = keyed(onTied, 'Shift+X')
  assert.equal(uncut.score, onTied.score)
  assert.equal(
    uncut.notice,
    'Halving needs a note with no dot, tie, or tuplet.',
  )
})

test('Shift+M makes one voice of a measure of two, and one undo brings both back', () => {
  const opening = keyed(accompanied(), 'Shift+M')
  assert.deepEqual(voicesAt(opening, 0, 0), [
    'r:quarter C3+E3+G3:quarter r:quarter E3+G3+C4:quarter',
  ])
  assert.deepEqual(keyed(opening, 'u').score, accompaniment())
  const split = { part: 0, staff: 0, measure: 31, voice: 0, event: 2 }
  const joined = keyed(select(accompanied(), split), 'Shift+M')
  assert.deepEqual(voicesAt(joined, 0, 31), [
    'r:quarter B2+D3+G3:quarter r:quarter D3+G3+B3:quarter',
  ])
  assert.equal(joined.notice, 'One voice now in measure 32.')
})

test('Shift+M where one voice cannot be made changes nothing and says why', () => {
  const single = keyed(accompanied(), ']')
  const same = keyed(single, 'Shift+M')
  assert.equal(same.score, single.score)
  assert.equal(same.notice, 'The staff has one voice here already.')
  // A whole note over a half note: the two sound together.
  const upper = type(setBase(toggleNotes(piano(1)), 'whole'), 'G')
  const first = select(toNormal(upper), eventOf(0, 0))
  const under = type(setBase(setVoice(toggleNotes(first), 1), 'half'), 'C')
  const both = toNormal(under)
  const apart = keyed(both, 'Shift+M')
  assert.equal(apart.score, both.score)
  assert.equal(apart.notice, 'Measure 1 keeps two voices: both sound together.')
})

test('a length key with several notes selected gives each that length, or names the measure where it does not fit', () => {
  const bass = keyed(
    accompanied(),
    'j',
    'Shift+ArrowRight',
    'Shift+ArrowRight',
    'Shift+ArrowRight',
  )
  const halves = keyed(bass, '6')
  assert.deepEqual(voicesAt(halves, 1, 0), ['C1:half G1:half'])
  assert.deepEqual(keyed(halves, 'u').score, accompaniment())
  const chords = keyed(
    accompanied(),
    ']',
    'Shift+ArrowRight',
    'Shift+ArrowRight',
    'Shift+ArrowRight',
  )
  const refused = keyed(chords, '7')
  assert.equal(refused.score, chords.score)
  assert.equal(refused.notice, 'Doesn’t fit in measure 2.')
})

test('{ and } select by measure, and Shift+Home and Shift+End to the ends of the score', () => {
  const three = keyed(accompanied(), ']', ']', 'm', '}', '}')
  assert.deepEqual(measuresOf(three), [
    'staff 0, measure 2',
    'staff 0, measure 3',
    'staff 0, measure 4',
  ])
  assert.deepEqual(measuresOf(keyed(three, '{')), [
    'staff 0, measure 2',
    'staff 0, measure 3',
  ])
  assert.equal(measuresOf(keyed(three, 'Shift+End')).length, 35)
  assert.deepEqual(measuresOf(keyed(three, 'Shift+Home')), [
    'staff 0, measure 0',
    'staff 0, measure 1',
    'staff 0, measure 2',
  ])
  // In Normal they take the notes from the selected one to the measure's.
  const notes = keyed(accompanied(), 'j', '}')
  assert.deepEqual(
    selected(notes).map(({ measure, event }) => `${measure}:${event}`),
    ['0:0', '0:1', '0:2', '0:3', '1:0'],
  )
})

test('a length key in Measures gives its length to every note of the selected measures', () => {
  const halves = keyed(accompanied(), 'j', 'm', '}', '6')
  assert.deepEqual(voicesAt(halves, 1, 0), ['C1:half G1:half'])
  assert.deepEqual(voicesAt(halves, 1, 1), ['A0:half E1:half'])
  assert.deepEqual(voicesAt(halves, 1, 2), [
    'F1:quarter r:quarter C2:quarter r:quarter',
  ])
  assert.deepEqual(keyed(halves, 'u').score, accompaniment())
  const none = keyed(blank(), 'm', '6')
  assert.equal(none.notice, 'Only rests here: nothing to change.')
})

// Two measures of a whole note over a quarter note that ends its voice
// there, and two that are empty.
function shortVoices(): Editor {
  const upper = toNormal(
    type(setBase(toggleNotes(piano(4)), 'whole'), 'G', 'A'),
  )
  const lower = (editor: Editor, measure: number, step: Step) => {
    const at = select(toNormal(editor), eventOf(measure, 0))
    const typed = type(setBase(setVoice(toggleNotes(at), 1), 'quarter'), step)
    const rests = select(toNormal(typed), {
      ...eventOf(measure, 1),
      voice: 1,
    })
    return keyed(rests, 'Shift+ArrowRight', 'Backspace')
  }
  return lower(lower(upper, 0, 'C'), 1, 'D')
}

test('a second voice that ends early is pasted with each note on its own beat', () => {
  const start = shortVoices()
  assert.deepEqual(voicesAt(start, 0, 1), ['A4:whole', 'D5:quarter'])
  const measures = copy(keyed(select(start, eventOf(0, 0)), 'm', '}'))
  const pasted = paste(keyed(measures, ']'))
  assert.deepEqual(voicesAt(pasted, 0, 2), ['G4:whole', 'C5:quarter'])
  assert.deepEqual(voicesAt(pasted, 0, 3), ['A4:whole', 'D5:quarter'])
  // A run over the barline in Normal, into the first voice of measure 3,
  // whose rests are all printed.
  const run = copy(
    keyed(select(start, { ...eventOf(0, 0), voice: 1 }), 'Shift+ArrowRight'),
  )
  const again = paste(select(run, eventOf(2, 0)))
  assert.deepEqual(voicesAt(again, 0, 2), ['C5:quarter r:quarter r:half'])
  assert.deepEqual(voicesAt(again, 0, 3), ['D5:quarter r:quarter r:half'])
})

test('selecting on to a note of the other staff says how both are selected', () => {
  const lower = { ...eventOf(0, 0), staff: 1 }
  const across = select(accompanied(), lower, true)
  assert.deepEqual(selected(across), [lower])
  assert.equal(
    across.notice,
    'A selection stays on one staff: press M twice for both.',
  )
  const measures = keyed(accompanied(), 'm')
  assert.equal(
    select(measures, lower, true).notice,
    'A selection stays on one staff: press M for both.',
  )
  // With both staves selected already, it goes on to that measure.
  const both = select(keyed(measures, 'm'), { ...lower, measure: 2 }, true)
  assert.equal(both.notice, undefined)
  assert.equal(selectedMeasures(both).length, 6)
})

// The left hand's first chord of Ode to Joy, C, E, and G, while editing.
const LEFT_HAND: EventRef = {
  part: 0,
  staff: 1,
  measure: 0,
  voice: 0,
  event: 0,
}

function editingOde(): Editor {
  return setEditing(openScore(odeToJoy()), true)
}

// The notes of the left hand's first chord, lowest first.
function leftHand(editor: Editor): string {
  return eventAt(editor.score, LEFT_HAND)
    .notes.map(
      (note) => note.step + ['b', '', '#'][note.alter + 1] + note.octave,
    )
    .join('+')
}

// The staff lines the notes of that chord are on, as a press reads them.
function leftHandLines(editor: Editor): number[] {
  const { clef } = staffMeasureAt(editor.score, LEFT_HAND)
  return eventAt(editor.score, LEFT_HAND).notes.map((note) =>
    staffLine(clef, note),
  )
}

test('a press on one head of a chord picks that note, and a step, an accidental, and Delete change it alone', () => {
  const editor = editingOde()
  const lines = leftHandLines(editor)
  const pressed = pressOn(editor, LEFT_HAND, lines, lines[1] ?? NaN)
  assert.equal(pressed.selection?.picked, 1)
  const up = pitchSteps(pressed, 1)
  assert.equal(leftHand(up), 'C3+F3+G3')
  assert.equal(up.selection?.picked, 1)
  assert.equal(leftHand(pitchAlter(up, 1)), 'C3+F#3+G3')
  assert.equal(leftHand(pitchOctave(pressed, 1)), 'C3+G3+E4')
  const gone = remove(up)
  assert.equal(leftHand(gone), 'C3+G3')
  assert.equal(gone.selection?.picked, undefined)
  assert.equal(leftHand(undo(up)), 'C3+E3+G3')
})

test('a press beside the heads of a chord takes it whole, and outside Normal a press picks nothing', () => {
  const editor = editingOde()
  const lines = leftHandLines(editor)
  const beside = pressOn(editor, LEFT_HAND, lines, (lines[2] ?? NaN) - 4)
  assert.equal(beside.selection?.picked, undefined)
  assert.equal(leftHand(pitchSteps(beside, 1)), 'D3+F3+A3')
  const viewing = pressOn(
    openScore(odeToJoy()),
    LEFT_HAND,
    lines,
    lines[1] ?? NaN,
  )
  assert.equal(viewing.selection?.picked, undefined)
})

test('a press on a rest in Normal selects it and offers Notes', () => {
  const rested = remove(select(editingOde(), eventOf(0, 1)))
  const pressed = pressOn(rested, eventOf(0, 1), [], 4)
  assert.deepEqual(pressed.selection?.head, eventOf(0, 1))
  assert.equal(pressed.notice, 'A rest. “Notes” writes a note there.')
  assert.equal(pressed.offer, 'notes')
})

test('a press or a tap on a slash in Normal selects it and says nothing of a rest', () => {
  const slashed = typedLine(select(editingOde(), eventOf(0, 1)), 'slashes')
  const other = select(slashed, eventOf(0, 0))
  for (const pressing of [pressOn, tapOn]) {
    const pressed = pressing(other, eventOf(0, 1), [], 4)
    assert.deepEqual(pressed.selection?.head, eventOf(0, 1))
    assert.equal(pressed.notice, undefined)
    assert.equal(pressed.offer, undefined)
  }
})

test('; goes up a chord a note at a time and , down it, each then to the whole chord, and Escape goes back to the whole chord', () => {
  const whole = select(editingOde(), LEFT_HAND)
  const picks = (key: string) =>
    [1, 2, 3, 4].map(
      (presses) =>
        keyed(whole, ...Array.from({ length: presses }, () => key)).selection
          ?.picked,
    )
  assert.deepEqual(picks(';'), [0, 1, 2, undefined])
  assert.deepEqual(picks(','), [2, 1, 0, undefined])
  const top = keyed(whole, ',')
  assert.deepEqual(statusOf(top, 'keys'), {
    word: 'Edit',
    isSelecting: false,
    part: 'One note',
    detail: 'G3, highest of 3',
    does: 'Pitch, accidental, Delete: this note alone.',
    ends: 'Esc: the whole chord.',
  })
  assert.equal(
    statusOf(keyed(top, ','), 'keys').detail,
    'E3, 2 of 3 from the lowest',
  )
  const back = keyed(top, 'Escape')
  assert.deepEqual(back.selection, single(LEFT_HAND))
  assert.equal(back.mode.name, 'normal')
  const alone = pickStep(select(editingOde(), eventOf(0, 0)), 1)
  assert.equal(alone.notice, 'Select one chord first.')
})

test('in Notes one note of the chord just typed is picked and moved alone, and the next letter still goes after the chord', () => {
  const chord = keyed(blank(), 'n', 'c', 'Shift+e', 'Shift+g')
  assert.deepEqual(written(chord.score, 0)[0], 'C5+E5+G5:quarter')
  const lowered = keyed(chord, ',', 'ArrowDown')
  assert.deepEqual(written(lowered.score, 0)[0], 'C5+E5+F#5:quarter')
  assert.equal(statusOf(lowered, 'keys').part, 'One note')
  // Escape goes back to the whole chord before it leaves Notes.
  const whole = keyed(lowered, 'Escape')
  assert.equal(whole.mode.name, 'notes')
  assert.equal(whole.selection?.picked, undefined)
  assert.equal(keyed(whole, 'Escape').mode.name, 'normal')
  assert.deepEqual(written(keyed(lowered, 'd').score, 0).slice(0, 2), [
    'C5+E5+F#5:quarter',
    'D5:quarter',
  ])
})

test('in Notes, Delete takes the picked note alone wherever the cursor is, and a second press takes nothing', () => {
  const chord = keyed(blank(), 'n', 'c', 'd', 'Shift+f')
  const onChord = keyed(chord, 'e', 'h', 'h')
  for (const editor of [chord, onChord]) {
    const gone = keyed(editor, ';', 'Backspace')
    const left = ['C5:quarter', 'F#5:quarter']
    assert.deepEqual(written(gone.score, 0).slice(0, 2), left)
    for (const again of [remove(gone), cut(gone)]) {
      assert.equal(again.score, gone.score)
      assert.equal(
        again.notice,
        'Already gone. Move, then Delete takes the note before.',
      )
    }
  }
  const moved = keyed(chord, ';', 'Backspace', 'h', 'l', 'Backspace')
  assert.deepEqual(written(moved.score, 0).slice(0, 2), [
    'C5:quarter',
    'r:quarter',
  ])
})

test('with the keys of the staves going through a chord, K and J pick its notes one by one before the next staff', () => {
  const whole = select(editingOde(), LEFT_HAND)
  const up = [1, 2, 3].map(
    (presses) =>
      Array.from({ length: presses }).reduce<Editor>(
        (editor) => stepThroughChord(editor, 1),
        whole,
      ).selection,
  )
  assert.deepEqual(
    up.map((selection) => selection?.picked),
    [0, 1, 2],
  )
  const above = stepThroughChord({ ...whole, selection: up[2] }, 1)
  assert.equal(above.selection?.head.staff, 0)
  assert.equal(stepThroughChord(whole, -1).selection?.picked, 2)
  // From one note, as the melody's are, they go straight to the staff.
  const melody = select(editingOde(), eventOf(0, 0))
  assert.equal(stepThroughChord(melody, -1).selection?.head.staff, 1)
  // The keys are theirs only where Options has them so.
  const where = { ...at('normal', 'piano'), chordKeys: 'staff' } as const
  assert.equal(
    commandFor(press('k'), where)?.title,
    'Note above, then staff above',
  )
  assert.equal(
    commandFor(press('k'), at('normal', 'piano'))?.title,
    'Staff above',
  )
  assert.equal(
    commandFor(press('k'), { ...where, mode: 'measures' })?.title,
    'Staff above',
  )
})

test('with the arrows as the letters, an arrow does what its letter does, and Shift with up or down changes the pitch', () => {
  const where = { ...at('normal', 'piano'), arrows: 'letters' } as const
  const titled = (key: string, held: { shift?: true } = {}) =>
    commandFor(press(key, held), where)?.title
  assert.deepEqual(
    ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'].map((key) =>
      titled(key),
    ),
    ['Previous note', 'Staff below', 'Staff above', 'Next note'],
  )
  assert.equal(titled('ArrowUp', { shift: true }), 'Up a step')
  assert.equal(titled('ArrowDown', { shift: true }), 'Down a step')
  assert.equal(titled('ArrowRight', { shift: true }), 'Select to next note')
  // As other notation programs have them, up and down change the pitch.
  assert.equal(
    commandFor(press('ArrowUp'), at('normal', 'piano'))?.title,
    'Up a step',
  )
})

test('what names a command’s keys follows how the arrows are read, and a text box keeps its own', () => {
  const up = commandById('up')
  assert.equal(keysText(up, 'notation'), '↑ or Shift+K')
  assert.equal(keysText(up, 'letters'), 'Shift+↑ or Shift+K')
  assert.equal(keysText(commandById('previous'), 'letters'), '← or H')
  const keysAt = (where: Where, title: string) =>
    keysIn(where).find(({ command }) => command.title === title)?.keys
  const normal = { ...at('normal', 'piano'), arrows: 'letters' } as const
  assert.deepEqual(keysAt(normal, 'Up a step'), ['Shift+ArrowUp', 'Shift+K'])
  assert.deepEqual(keysAt(normal, 'Staff above'), [
    'ArrowUp',
    'Alt+ArrowUp',
    'K',
  ])
  const lyrics = at('lyrics', 'piano')
  assert.deepEqual(keysIn({ ...lyrics, arrows: 'letters' }), keysIn(lyrics))
})

test('a note goes up and down an octave from the letters, with no arrow key', () => {
  const start = select(editingOde(), eventOf(0, 0))
  assert.equal(written(keyed(start, 'Ctrl+Shift+k').score, 0)[0], 'E5:quarter')
  assert.equal(written(keyed(start, 'Ctrl+Shift+j').score, 0)[0], 'E3:quarter')
})

test('Shift with a letter adds the note nearest the picked note of a chord, and says when the chord has it', () => {
  const lowest = pick(editingOde(), LEFT_HAND, 0)
  assert.equal(leftHand(keyed(lowest, 'Shift+d')), 'C3+D3+E3+G3')
  assert.equal(
    leftHand(keyed(select(lowest, LEFT_HAND), 'Shift+d')),
    'C3+E3+G3+D4',
  )
  const same = keyed(lowest, 'Shift+c')
  assert.equal(same.score, lowest.score)
  assert.equal(same.notice, 'C3 is in the chord already.')
})

test('with Chord on, a letter goes into the chord one of whose notes was picked, and leaves that note', () => {
  const picked = pick(editingOde(), LEFT_HAND, 0)
  assert.equal(leftHand(keyed(picked, 'n', 'o', 'b')), 'C3+E3+G3+B3')
})

test('“Add note” on a rest after a change of clef puts the note in the middle of the staff the new clef gives', () => {
  const third = select(fourQuarters(), eventOf(0, 2))
  const rest = remove(typedLine(third, 'clef bass'))
  assert.deepEqual(written(addAbove(rest).score, 0), [
    'C5:quarter',
    'D5:quarter',
    'D3:quarter',
    'F5:quarter',
  ])
})

test('a picked note goes over the lines and spaces of the chord’s other notes, and takes none of them along', () => {
  const added = addAbove(select(editingOde(), LEFT_HAND))
  const stepped = (editor: Editor, by: 1 | -1, times: number) =>
    Array.from({ length: times }).reduce<Editor>(
      (moved) => pitchSteps(moved, by),
      editor,
    )
  const under = stepped(added, -1, 6)
  assert.equal(leftHand(under), 'G2+C3+E3+G3')
  assert.equal(under.selection?.picked, 0)
  const over = stepped(pick(editingOde(), LEFT_HAND, 0), 1, 3)
  assert.equal(leftHand(over), 'E3+G3+A3')
  assert.equal(over.selection?.picked, 2)
  // A drag of several steps ends where the arrows would, or one past it.
  const dragged = pitchSteps(pick(editingOde(), LEFT_HAND, 0), 4)
  assert.equal(leftHand(dragged), 'E3+G3+A3')
  // An octave goes one further over a note that is there.
  const octaves = pitchSteps(pick(editingOde(), LEFT_HAND, 2), 3)
  assert.equal(leftHand(octaves), 'C3+E3+C4')
  assert.equal(
    leftHand(pitchOctave(pick(octaves, LEFT_HAND, 0), 1)),
    'E3+C4+C5',
  )
})

test('a picked note keeps its finger when it goes past another, and an accidental does not make two notes one', () => {
  const numbered = finger(select(editingOde(), LEFT_HAND), '5 3 1')
  const over = pitchSteps(pitchSteps(pick(numbered, LEFT_HAND, 0), 1), 1)
  assert.deepEqual(
    eventAt(over.score, LEFT_HAND).notes.map((note) => note.finger),
    [3, 5, 1],
  )
  const close = {
    ...editingOde(),
    score: setNotes(odeToJoy(), LEFT_HAND, [
      { step: 'C', alter: 0, octave: 3 },
      { step: 'C', alter: 1, octave: 3 },
    ]),
  }
  const refused = pitchAlter(pick(close, LEFT_HAND, 0), 1)
  assert.equal(leftHand(refused), 'C3+C#3')
  assert.equal(refused.notice, 'The chord has that note already.')
})

test('no step, drag, octave, or added note goes past the range of the instrument, and nothing writes one a file has no room for', () => {
  const tune = select(editingOde(), eventOf(0, 0))
  assert.equal(written(pitchSteps(tune, 40).score, 0)[0], 'C8:quarter')
  assert.equal(written(pitchSteps(tune, -40).score, 0)[0], 'A0:quarter')
  const top = pitchSteps(tune, 40)
  for (const past of [pitchSteps(top, 1), pitchOctave(top, 1), addAbove(top)]) {
    assert.equal(past.score, top.score)
    assert.equal(past.notice, 'A piano has no note that high.')
  }
  const flat = pitchAlter(pitchSteps(tune, -40), -1)
  assert.equal(flat.notice, 'A piano has no note that low.')
  const chord = pitchSteps(pick(editingOde(), LEFT_HAND, 2), 60)
  assert.equal(leftHand(chord), 'C3+E3+C8')
  // A note that a file came with, past the range, can still be brought back.
  const low = { step: 'C', alter: 0, octave: 0 } as const
  const imported = {
    ...tune,
    score: setNotes(tune.score, eventOf(0, 0), [low]),
  }
  assert.equal(written(pitchSteps(imported, 1).score, 0)[0], 'D0:quarter')
  const under = pitchSteps(imported, -1)
  assert.equal(under.notice, 'A piano has no note that low.')
  // The whole score is moved as far as notes are written.
  const down = transpose(imported, -12)
  assert.equal(down.score, imported.score)
  assert.equal(down.notice, 'No lower than octave 0.')
})

// A guitar's chord of E4 on its first string and again on its second.
function unison(): Editor {
  const e4 = { step: 'E', alter: 0, octave: 4 } as const
  const editor = guitar()
  const notes = [
    { ...e4, string: 1, fret: 0 },
    { ...e4, string: 2, fret: 5 },
  ]
  return { ...editor, score: setNotes(editor.score, eventOf(0, 0), notes) }
}

test('of two notes of one pitch on a guitar’s strings, the picked one alone is moved or deleted', () => {
  const second = pick(setEditing(unison(), true), eventOf(0, 0), 1)
  const notesIn = (editor: Editor) =>
    eventAt(editor.score, eventOf(0, 0)).notes.map(
      ({ step, string }) => `${step} on ${string ?? 'any'}`,
    )
  assert.deepEqual(notesIn(remove(second)), ['E on 1'])
  const up = pitchSteps(second, 1)
  assert.deepEqual(notesIn(up), ['E on 1', 'F on any'])
  assert.equal(up.selection?.picked, 1)
  const first = pick(second, eventOf(0, 0), 0)
  assert.deepEqual(notesIn(remove(first)), ['E on 2'])
})

test('Delete on a picked note says at a second press that the note is gone, and leaves the rest of the chord', () => {
  const gone = remove(pick(editingOde(), LEFT_HAND, 1))
  for (const again of [remove(gone), cut(gone)]) {
    assert.equal(leftHand(again), 'C3+G3')
    assert.equal(
      again.notice,
      'Already gone. Click the chord, or go off it and back.',
    )
  }
  assert.equal(leftHand(remove(select(gone, LEFT_HAND))), '')
})

test('a note stays picked through a length, a tie, a staccato, and a measure added before it, so Delete still takes it alone', () => {
  const picked = pick(editingOde(), LEFT_HAND, 1)
  // The chord lasts its whole measure, so a dot has room once it is shorter.
  const short = keyed(picked, '5')
  for (const [before, key] of [
    [picked, '5'],
    [short, '.'],
    [picked, 't'],
    [picked, 'Shift+S'],
  ] as const) {
    const changed = keyed(before, key)
    assert.notEqual(changed.score, before.score, key)
    assert.equal(changed.selection?.picked, 1, key)
    assert.equal(leftHand(remove(changed)), 'C3+G3', key)
  }
  assert.equal(addMeasure(picked, 'before').selection?.picked, 1)
})

test('a note is picked only in Normal: an undo in Notes or Measures leaves the next change to the whole chord', () => {
  const changed = pitchSteps(pick(editingOde(), LEFT_HAND, 1), 1)
  const back = undo(keyed(changed, 'm'))
  assert.equal(back.mode.name, 'measures')
  assert.equal(pickedNote(back), undefined)
  assert.equal(leftHand(pitchSteps(back, 1)), 'D3+F3+A3')
  assert.equal(pickedNote(undo(changed))?.place, 1)
})

test('with one note picked a typed finger is that note’s, and Copy and Cut take it alone', () => {
  const picked = pick(editingOde(), LEFT_HAND, 1)
  const fingersOn = (editor: Editor) =>
    eventAt(editor.score, LEFT_HAND).notes.map((note) => note.finger)
  assert.deepEqual(fingersOn(finger(picked, '3')), [undefined, 3, undefined])
  assert.equal(
    finger(picked, '3 1').notice,
    'There are more fingers than notes here.',
  )
  const taken = cut(picked)
  assert.equal(leftHand(taken), 'C3+G3')
  assert.equal(leftHand(paste(select(taken, LEFT_HAND))), 'E3')
  assert.equal(leftHand(paste(copy(picked))), 'E3')
})

test('Add note is refused in words on a recorder’s note and on a guitar chord with a note on every string', () => {
  const recorder = addAbove(melody())
  assert.deepEqual(written(recorder.score, 0), written(melody().score, 0))
  assert.equal(recorder.notice, 'A recorder plays one note at a time.')
  const five = Array.from({ length: 4 }).reduce<Editor>(
    addAbove,
    select(setEditing(unison(), true), eventOf(0, 0)),
  )
  assert.equal(eventAt(five.score, eventOf(0, 0)).notes.length, 6)
  const full = addAbove(five)
  assert.equal(full.score, five.score)
  assert.equal(full.notice, 'All 6 strings have a note already.')
})

test('a run selected in Normal is given a length whole, and is said with what applies to all of it', () => {
  const run = select(select(editingOde(), eventOf(0, 0)), eventOf(0, 3), true)
  assert.equal(
    selectingInWords(run, 'keys')?.does,
    'To all: length, hold, pitch, Copy, Delete.',
  )
  const eighths = keyed(run, '4')
  assert.deepEqual(
    written(eighths.score, 0).filter((name) => !name.startsWith('r')),
    ['E4:eighth', 'E4:eighth', 'F4:eighth', 'G4:eighth'],
  )
  // A length goes over the rests after a note.
  const quarters = keyed(eighths, '5')
  assert.deepEqual(written(quarters.score, 0), [
    'E4:quarter',
    'E4:quarter',
    'F4:quarter',
    'G4:quarter',
  ])
  assert.deepEqual(selectingInWords(remove(run), 'keys'), {
    count: '4 rests',
    does: 'To all: Copy, Delete.',
    ends: 'Esc or a move ends.',
  })
  assert.equal(selectingInWords(select(run, eventOf(0, 1)), 'keys'), undefined)
})

test('V holds selecting on, where L takes a note more and a length is given to all of them and leaves them selected', () => {
  const four = keyed(select(editingOde(), eventOf(0, 0)), 'v', 'l', 'l', 'l')
  assert.deepEqual(four.mode, { name: 'normal', selecting: true })
  assert.deepEqual(selectingInWords(four, 'keys'), {
    count: '4 notes',
    does: 'To all: length, hold, pitch, Copy, Delete.',
    ends: 'H or L takes more. Esc ends.',
  })
  assert.equal(
    selectingInWords(four, 'touch')?.ends,
    'Tap a note: all up to it.',
  )
  const eighths = keyed(four, '4')
  assert.deepEqual(
    written(eighths.score, 0).filter((name) => !name.startsWith('r')),
    ['E4:eighth', 'E4:eighth', 'F4:eighth', 'G4:eighth'],
  )
  // The selection stays, so that a second change follows the first.
  assert.deepEqual(eighths.mode, { name: 'normal', selecting: true })
  assert.deepEqual(written(keyed(eighths, '5').score, 0), [
    'E4:quarter',
    'E4:quarter',
    'F4:quarter',
    'G4:quarter',
  ])
  // H gives a note back, and the brackets and the ends go by measure.
  assert.equal(selected(keyed(four, 'h')).length, 3)
  assert.equal(selected(keyed(four, ']')).length, 5)
  assert.equal(selected(keyed(four, ']', '^')).length, 1)
  // A selection has one staff to grow along.
  const below = keyed(four, 'j')
  assert.equal(below.selection, four.selection)
  assert.equal(below.notice, 'One staff at a time. In Measures, M takes both.')
})

test('while V holds selecting on, no one note is picked, by a key, by Undo, or by “Add note”, and Delete takes the whole chord', () => {
  const held = keyed(select(editingOde(), LEFT_HAND), 'v')
  const refused = [
    keyed(held, ';'),
    keyed(held, ','),
    // The picked note's step is undone with selecting held on.
    keyed(pick(editingOde(), LEFT_HAND, 0), 'ArrowUp', 'v', 'u', ';'),
  ]
  for (const editor of refused) {
    assert.equal(
      editor.notice,
      'Selecting takes whole chords. Esc, then pick a note.',
    )
    assert.equal(statusOf(editor, 'keys').detail, '1 note')
    assert.equal(leftHand(remove(editor)), '')
  }
  assert.equal(pickedNote(stepThroughChord(held, 1)), undefined)
  assert.equal(addAbove(held).selection?.picked, undefined)
})

test('while V holds selecting on, a press in another voice, a double press, and M keep what is selected, and a change of voice is refused', () => {
  // A second voice under the first measure's four notes.
  const second = { ...eventOf(0, 0), voice: 1 }
  const place = { part: 0, staff: 0, measure: 0, voice: 1, tick: 0 }
  const start = editingOde()
  const { score } = writeEvents(start.score, place, [
    {
      duration: { base: 'whole', dots: 0 },
      notes: [{ step: 'C', alter: 0, octave: 4 }],
    },
  ])
  const from = select({ ...start, score }, eventOf(1, 3))
  const five = keyed(from, 'v', 'h', 'h', 'h', 'h')
  assert.equal(selected(five).length, 5)
  const pressed = selectTowards(five, second)
  assert.equal(selected(pressed).length, 8)
  assert.deepEqual(pressed.selection?.anchor, eventOf(1, 3))
  const voiced = setVoice(five, 1)
  assert.equal(voiced.selection, five.selection)
  assert.equal(voiced.notice, 'One voice at a time. Esc ends selecting.')
  assert.equal(selected(selectMeasureTowards(five, eventOf(0, 2))).length, 8)
  const on = keyed(select(start, eventOf(0, 0)), 'v')
  assert.equal(selected(selectMeasureTowards(on, eventOf(1, 1))).length, 8)

  const measures = keyed(editingOde(), 'm', 'v', 'l', 'm', 'l')
  assert.equal(measuresDetail(measures), '1 to 3 of 16 · both staves')
  const staves = keyed(selectBothStaves(five), 'l')
  assert.equal(staves.selection?.anchor.measure, 1)
})

test('several notes selected in Notes, Fingers, or View are named on the status line, and Escape ends that before the mode', () => {
  const start = select(editingOde(), eventOf(0, 0))
  const notes = keyed(start, 'n', '}')
  assert.deepEqual(statusOf(notes, 'keys'), {
    word: 'Notes',
    isSelecting: false,
    part: 'Select',
    detail: '5 notes',
    does: 'To all: pitch, marks, Copy.',
    ends: 'Esc or a move ends.',
  })
  const one = keyed(notes, 'Escape')
  assert.equal(one.mode.name, 'notes')
  assert.equal(statusOf(one, 'keys').part, undefined)
  assert.equal(keyed(one, 'Escape').mode.name, 'normal')
  const fingers = statusOf(keyed(start, '#', '}'), 'keys')
  assert.equal(fingers.part, 'Select')
  assert.equal(fingers.detail, '5 notes · right hand, above')
  const view = statusOf(keyed(start, 'z', 'Shift+ArrowRight'), 'keys')
  assert.deepEqual(
    [view.word, view.part, view.detail, view.does, view.ends],
    ['View', 'Select', '2 notes', 'To all: Copy.', 'Esc or a move ends.'],
  )
})

test('Escape or V ends selecting on the note its far end was on, and L then moves without selecting', () => {
  const three = keyed(select(editingOde(), eventOf(0, 0)), 'v', 'l', 'l')
  for (const key of ['Escape', 'v']) {
    const ended = keyed(three, key)
    assert.deepEqual(ended.mode, { name: 'normal' }, key)
    assert.deepEqual(ended.selection, single(eventOf(0, 2)), key)
    assert.deepEqual(keyed(ended, 'l').selection, single(eventOf(0, 3)), key)
  }
})

test('Shift with an arrow selects as V does, and a plain move then ends it, while Shift with H or L does nothing', () => {
  const start = select(editingOde(), eventOf(0, 0))
  const two = keyed(start, 'Shift+ArrowRight')
  assert.deepEqual(two.mode, { name: 'normal' })
  assert.equal(selectingInWords(two, 'keys')?.count, '2 notes')
  assert.equal(
    selectingInWords(keyed(start, 'v', 'l'), 'keys')?.count,
    '2 notes',
  )
  assert.deepEqual(keyed(two, 'l').selection, single(eventOf(0, 2)))
  // V holds on what Shift selected.
  assert.equal(selected(keyed(two, 'v', 'l')).length, 3)
  for (const [key, told] of [
    ['Shift+l', 'Shift+L does nothing in Edit.'],
    ['Shift+h', 'Shift+H does nothing in Edit.'],
  ] as const) {
    const refused = keyed(keyed(start, 'l'), key)
    assert.deepEqual(refused.selection, single(eventOf(0, 1)), key)
    assert.equal(refused.notice, told)
  }
})

test('Z goes to View, and V does not', () => {
  assert.equal(keyed(editingOde(), 'z').mode.name, 'view')
  assert.equal(keyed(editingOde(), 'm', 'z').mode.name, 'view')
  assert.equal(keyed(editingOde(), 'v').mode.name, 'normal')
  const viewing = keyed(openScore(odeToJoy()), 'v')
  assert.equal(viewing.mode.name, 'view')
  assert.equal(viewing.notice, 'Viewing. E to edit.')
})

test('in Measures V holds selecting on by measure, and Escape ends it there', () => {
  const three = keyed(editingOde(), 'm', 'v', 'l', 'l')
  assert.deepEqual(measuresOf(three), [
    'staff 0, measure 0',
    'staff 0, measure 1',
    'staff 0, measure 2',
  ])
  assert.equal(selectingInWords(three, 'keys')?.count, 'measures 1 to 3 of 16')
  assert.deepEqual(measuresOf(keyed(three, 'h')), [
    'staff 0, measure 0',
    'staff 0, measure 1',
  ])
  const ended = keyed(three, 'Escape')
  assert.deepEqual(ended.mode, { name: 'measures', staves: 'one' })
  assert.deepEqual(measuresOf(ended), ['staff 0, measure 2'])
  assert.deepEqual(measuresOf(keyed(ended, 'l')), ['staff 0, measure 3'])
  for (const key of ['Shift+l', 'Shift+h']) {
    assert.deepEqual(measuresOf(keyed(ended, key)), ['staff 0, measure 2'], key)
  }
})

test('the Select button holds selecting on and off as V does, and “Normal” ends it', () => {
  const start = select(editingOde(), eventOf(0, 0))
  const held = toggleSelecting(start)
  assert.deepEqual(held.mode, { name: 'normal', selecting: true })
  assert.deepEqual(toggleSelecting(held).mode, { name: 'normal' })
  const ended = commandById('normal').edit?.(keyed(held, 'l', 'l'), '')
  assert.deepEqual(ended?.mode, { name: 'normal' })
  assert.deepEqual(ended?.selection, single(eventOf(0, 2)))
})

test('a longer length for one note is refused where it would take the note after it, as for several, and goes over rests', () => {
  const first = select(editingOde(), eventOf(0, 0))
  const longer = keyed(first, '6')
  assert.equal(longer.score, first.score)
  assert.equal(longer.notice, 'Doesn’t fit in measure 1.')
  // Over the rest that deleting the next note leaves, it fits.
  const cleared = select(remove(select(first, eventOf(0, 1))), eventOf(0, 0))
  assert.equal(written(keyed(cleared, '6').score, 0)[0], 'E4:half')
})

test('a note made longer or shorter goes a step at a time through the lengths, the dotted ones too, and stops at the last', () => {
  const typed = type(toggleNotes(blank(1)), 'C')
  let editor = select(toggleNotes(typed), eventOf(0, 0))
  const stepTo = (by: 1 | -1, lengths: string[]) => {
    for (const length of lengths) {
      editor = stepLength(editor, by)
      assert.equal(written(editor.score, 0)[0], `C5:${length}`)
    }
  }
  stepTo(1, ['quarter.', 'half', 'half.', 'whole'])
  assert.equal(stepNeeds(editor, 1), 'No note here is longer.')
  assert.equal(stepLength(editor, 1).score, editor.score)
  stepTo(-1, ['half.', 'half', 'quarter.', 'quarter', 'eighth.', 'eighth'])
  stepTo(-1, ['16th', '32nd', '64th'])
  assert.equal(stepNeeds(editor, -1), 'No note here is shorter.')
  assert.equal(stepNeeds(undo(editor), -1), undefined)
})

test('several notes made longer each go a step from their own length, and change nothing where one has no room', () => {
  let typed = typeRest(type(toggleNotes(blank(1)), 'C'))
  typed = type(setBase(typed, 'eighth'), 'D')
  const both: Editor = {
    ...toggleNotes(typed),
    selection: { anchor: eventOf(0, 0), head: eventOf(0, 2), by: 'person' },
  }
  const longer = stepLength(both, 1)
  assert.deepEqual(written(longer.score, 0), [
    'C5:quarter.',
    'r:eighth',
    'D5:eighth.',
    'r:16th',
    'r:quarter',
  ])
  assert.deepEqual(longer.selection?.head, eventOf(0, 2))
  const refused = stepLength(select(editingOde(), eventOf(0, 0)), 1)
  assert.equal(refused.notice, 'Doesn’t fit in measure 1.')
})

test('a note of a triplet made longer stays in its triplet', () => {
  let editor = toggleTriplet(setBase(toggleNotes(blank()), 'eighth'))
  editor = toggleNotes(type(editor, 'G'))
  editor = stepLength(select(editor, eventOf(0, 0)), 1)
  assert.equal(written(editor.score, 0)[0], 'G4:eighth.3')
})

test('a length or a dot on the last note of a measure is refused where it would take a note after the barline, and goes over rests there', () => {
  const start = keyed(blank(), 'n', 'c', 'd', 'e', 'f', 'g', 'Escape')
  const last = select(start, eventOf(0, 3))
  for (const key of ['6', '.']) {
    const longer = keyed(last, key)
    assert.equal(longer.score, last.score)
    assert.equal(longer.notice, 'Doesn’t fit in measure 1.')
  }
  const cleared = select(remove(select(start, eventOf(1, 0))), eventOf(0, 3))
  const over = keyed(cleared, '6').score
  assert.equal(written(over, 0)[3], 'F#5:quarter~')
  assert.equal(written(over, 1)[0], 'F#5:quarter')
})

test('a move past an end, a voice that is not there, a rest’s pitch, and Undo with nothing done say why they change nothing', () => {
  const first = select(editingOde(), eventOf(0, 0))
  const end = keyed(first, '$', 'l', 'l', 'l', 'l')
  const rest = keyed(first, 'Backspace', 'Shift+k')
  assert.deepEqual(
    [
      keyed(first, 'h'),
      end,
      keyed(first, '['),
      keyed(first, '$', ']'),
      keyed(first, 'k'),
      keyed(first, 'j', 'j'),
      setVoice(first, 1),
      rest,
      keyed(first, 'u'),
      keyed(first, 'Shift+u'),
    ].map(({ notice }) => notice),
    [
      'Nothing comes before this.',
      'Nothing comes after this.',
      'This is the first measure.',
      'This is the last measure.',
      'There is no staff above this one.',
      'There is no staff below this one.',
      'Voice 2 has nothing here yet: it is written in Notes.',
      'A rest has no pitch to change.',
      'Nothing to undo.',
      'Nothing to redo.',
    ],
  )
})

test('a shortcut that does its work in another mode is kept from the browser, and one of no command is left to it', () => {
  const inView = at('view', 'piano')
  const octave = press('k', { ctrl: true, shift: true })
  assert.equal(isShortcutElsewhere(octave, inView), true)
  assert.equal(isShortcutElsewhere(press('r', { ctrl: true }), inView), false)
  assert.equal(isShortcutElsewhere(press('ArrowUp'), inView), false)
})

test('a length a note has already, a dot on several notes, and Shift with Up say why they change nothing', () => {
  const first = select(editingOde(), eventOf(0, 0))
  const same = keyed(first, '5')
  assert.equal(same.notice, 'It has that length already.')
  assert.equal(same.past.length, 0)
  const dotted = keyed(first, 'Shift+ArrowRight', '.')
  assert.equal(dotted.score, first.score)
  assert.equal(
    dotted.notice,
    'A dot goes on one note. Select one, or set a length.',
  )
  // Nor is the next typed note dotted.
  assert.equal(dotted.duration.dots, 0)
  assert.equal(
    keyed(first, 'Shift+ArrowUp').notice,
    'Shift+Up arrow selects nothing: one staff at a time.',
  )
})

test('Copy and Cut say what they took and how it is put somewhere, and Paste with nothing copied says why it does nothing', () => {
  const run = select(select(editingOde(), eventOf(0, 0)), eventOf(0, 1), true)
  assert.equal(copy(run).notice, 'Copied 2 notes. Ctrl+V pastes.')
  assert.equal(cut(run).notice, 'Cut 2 notes. Ctrl+V pastes.')
  assert.equal(copy(keyed(run, 'm')).notice, 'Copied 1 measure. Ctrl+V pastes.')
  assert.equal(
    copy(openScore(odeToJoy())).notice,
    'Copied 1 note. Ctrl+V pastes in Edit.',
  )
  const nothing = paste(run)
  assert.equal(nothing.score, run.score)
  assert.equal(nothing.notice, 'Nothing copied. Select notes, then “Copy”.')
})

test('where the main pointer is a finger, what is said names the button a finger presses', (t) => {
  t.after(() => {
    mainPointer = 'fine'
  })
  mainPointer = 'coarse'
  const ode = editingOde()
  const run = select(select(ode, eventOf(0, 0)), eventOf(0, 1), true)
  assert.equal(
    remove(openScore(odeToJoy())).notice,
    'Viewing. Tap a note, then “Change”.',
  )
  assert.equal(
    keyed(keyed(run, 'm'), '2').notice,
    'A second ending follows a first. Put “First ending” first.',
  )
  // No mode is named, since a finger meets none.
  const refused = refuseUnoffered(commandById('otherSide'), ode)
  assert.equal(
    refused.notice,
    '“Next finger, other side” works with “Finger” on a piano staff.',
  )
  assert.equal(refused.offer, 'fingers')
  const voiceless = setVoice(ode, 1)
  assert.equal(
    voiceless.notice,
    'Voice 2 is empty. “Piano keys”, “+”, then “Voice 2”.',
  )
  assert.equal(voiceless.offer, 'notes')
})

test('what a finger copies is carried to the place it taps, until it is pasted or let go', (t) => {
  t.after(() => {
    mainPointer = 'fine'
  })
  mainPointer = 'coarse'
  const ode = editingOde()
  const run = select(select(ode, eventOf(0, 0)), eventOf(0, 1), true)
  const copied = copy(run)
  assert.deepEqual(copied.carried, {
    says: 'Copied 2 notes.',
    mode: { name: 'normal' },
    isPlaced: false,
  })
  assert.equal(copied.notice, undefined)
  assert.equal(cut(select(ode, eventOf(0, 0))).carried?.says, 'Cut 1 note.')

  const placed = choosePlace(copied, eventOf(2, 0))
  assert.equal(placed.carried?.isPlaced, true)
  const pasted = paste(placed)
  assert.equal(pasted.carried, undefined)
  assert.equal(pasted.notice, 'Pasted.')
  assert.equal(pasted.offer, 'undo')
  assert.deepEqual(pasted.selection?.anchor, eventOf(2, 0))
  assert.deepEqual(pasted.selection?.head, eventOf(2, 1))
  assert.equal(letGoOfCopied(copied).carried, undefined)
})

test('a measure copied while viewing is carried to the whole measure that is tapped', (t) => {
  t.after(() => {
    mainPointer = 'fine'
  })
  mainPointer = 'coarse'
  const viewing = select(openScore(odeToJoy()), eventOf(0, 1))
  const copied = copy(touch(viewing, { name: 'measures', staves: 'one' }))
  assert.equal(copied.carried?.says, 'Copied 1 measure.')
  const placed = choosePlace(copied, eventOf(2, 2))
  assert.equal(placed.mode.name, 'view')
  const pasted = paste(setEditing(placed, true))
  const [first, third] = [0, 2].map(
    (index) => pasted.score.parts[0]?.staves[0]?.measures[index]?.voices[0],
  )
  assert.deepEqual(
    third?.events.map(({ notes }) => notes),
    first?.events.map(({ notes }) => notes),
  )
})

test('what a finger touches while viewing is the mode that Change opens, and nothing is touched once it is left', () => {
  const viewing = select(openScore(odeToJoy()), eventOf(0, 1))
  assert.deepEqual(setEditing(viewing, true).mode, { name: 'normal' })
  const touched = touch(viewing, { name: 'measures', staves: 'one' })
  const changing = setEditing(touched, true)
  assert.deepEqual(changing.mode, { name: 'measures', staves: 'one' })
  assert.deepEqual(setEditing(changing, false).mode, { name: 'view' })
  assert.deepEqual(setReading(touched, true).mode, {
    name: 'view',
    reading: true,
  })
})

test('a finger that rests on a note selects on to it and says how much that took', () => {
  const rested = restOn(select(editingOde(), eventOf(0, 1)), eventOf(1, 0))
  assert.equal(selected(rested).length, 4)
  assert.equal(selectingInWords(rested, 'touch')?.count, '4 notes')
  const whole = restOn(keyed(editingOde(), 'm'), eventOf(2, 0))
  assert.equal(whole.notice, '3 measures selected. Tap one to select it alone.')
  const same = select(editingOde(), eventOf(0, 1))
  assert.equal(restOn(same, eventOf(0, 1)).notice, undefined)
})

test('Add note puts a note a third above the top one and picks it, and on a rest one in the middle of the staff', () => {
  const added = addAbove(select(editingOde(), LEFT_HAND))
  assert.equal(leftHand(added), 'C3+E3+G3+B3')
  assert.equal(added.selection?.picked, 3)
  assert.equal(leftHand(pitchSteps(added, 1)), 'C3+E3+G3+C4')
  const between = addAbove(pick(editingOde(), LEFT_HAND, 0))
  assert.equal(leftHand(between), 'C3+E3+F3+G3')
  const rested = remove(select(editingOde(), eventOf(0, 1)))
  assert.deepEqual(written(addAbove(rested).score, 0), [
    'E4:quarter',
    'B4:quarter',
    'F4:quarter',
    'G4:quarter',
  ])
  const run = select(select(editingOde(), eventOf(0, 0)), eventOf(0, 2), true)
  assert.equal(addAbove(run).score, run.score)
})

test('selecting on towards the other staff stays on its own staff, and offers both staves', () => {
  const first = select(editingOde(), eventOf(0, 1))
  const towards = selectTowards(first, { ...LEFT_HAND, measure: 2 })
  assert.deepEqual(towards.selection, {
    anchor: eventOf(0, 1),
    head: eventOf(2, 0),
    by: 'person',
  })
  assert.equal(
    towards.notice,
    'A selection stays on one staff: press M twice for both.',
  )
  assert.equal(towards.offer, 'bothStaves')
  const both = commandById('bothStaves').edit?.(towards, '')
  assert.ok(both)
  assert.deepEqual(both.mode, { name: 'measures', staves: 'part' })
  assert.equal(selectedMeasures(both).length, 6)
  // On its own staff, it selects as a click with Shift always has.
  const along = selectTowards(first, eventOf(1, 0))
  assert.equal(along.notice, undefined)
  assert.equal(selected(along).length, 4)
})

test('what a refused key or command is told comes with the way to where it works', () => {
  assert.equal(unboundOffer(press('g'), at('normal', 'piano')), 'notes')
  assert.equal(unboundOffer(press('r'), at('normal', 'piano')), 'measures')
  assert.equal(unboundOffer(press('a'), at('view', 'piano')), 'edit')
  assert.equal(unboundOffer(press('y'), at('normal', 'piano')), undefined)
  const normal = melody()
  const refused = refuseUnoffered(commandById('rest'), normal)
  assert.equal(refused.offer, 'notes')
  assert.equal(
    refuseUnoffered(commandById('rest'), keyed(normal, 'z')).offer,
    'edit',
  )
  // The offer goes with what was said, at the next edit.
  assert.equal(pitchSteps(refused, 1).offer, undefined)
})

test('every command has a button, or another command’s that does the same, unless it moves, selects, or is a key of a text box', () => {
  const without = COMMANDS.filter(
    ({ button, via, box, kind }) =>
      !button && !via && !box && kind !== 'moving',
  ).map(({ title }) => title)
  assert.deepEqual(without, [])
  for (const { via, title } of COMMANDS) {
    if (via) assert.ok(commandById(via).button, title)
  }
})

test('a button offered beside what is said goes where that says, in every mode and on every instrument, and works there', () => {
  for (const instrument of INSTRUMENTS) {
    const normal = setEditing(
      select(toNormal(keyed(scoreOf(instrument, 2), 'n', 'g')), eventOf(0, 0)),
      true,
    )
    for (const mode of MODES) {
      const there = goTo(normal, mode)
      for (const command of COMMANDS) {
        const where = `${command.title}, in ${mode} on a ${instrument}`
        const isHere = isOffered(command, whereOf(there))
        const told = isHere
          ? command.edit?.(there, '')
          : refuseUnoffered(command, there)
        if (!told?.offer) continue
        const offered = commandById(told.offer)
        assert.ok(isOffered(offered, whereOf(told)), where)
        const gone = offered.edit?.(told, '')
        assert.ok(gone, where)
        assert.notEqual(gone.mode.name, mode, where)
        if (!isHere && mode !== 'view') {
          assert.ok(isOffered(command, whereOf(gone)), where)
        }
      }
    }
  }
})

test('a key of another instrument’s fingers offers no mode where it would still do nothing', () => {
  assert.equal(unboundOffer(press('~'), at('normal', 'guitar')), undefined)
  assert.equal(unboundOffer(press('x'), at('normal', 'guitar')), undefined)
  assert.equal(unboundOffer(press('~'), at('normal', 'piano')), 'fingers')
})

test('both staves are offered wherever the button for them works, and a mode it goes to is on the button', () => {
  const left = { ...LEFT_HAND, measure: 2 }
  for (const [mode, notice, offer] of [
    ['normal', 'press M twice for both.', 'bothStaves'],
    ['fingers', 'press M twice for both.', 'bothStaves'],
    ['lyrics', '“Measures: both staves” takes both.', 'bothStaves'],
    ['measures', 'press M for both.', 'bothStaves'],
  ] as const) {
    const told = selectTowards(goTo(editingOde(), mode), left)
    assert.equal(told.notice, `A selection stays on one staff: ${notice}`)
    assert.equal(told.offer, offer)
    const both = commandById(offer).edit?.(told, '')
    assert.deepEqual(both?.mode, { name: 'measures', staves: 'part' })
  }
  const viewing = selectTowards(openScore(odeToJoy()), left)
  assert.equal(viewing.notice, 'A selection stays on one staff while viewing.')
  assert.equal(viewing.offer, undefined)
  assert.equal(commandById('bothStaves').name, 'Measures: both staves')
  assert.equal(commandById('selectAll').name, 'Measures: all')
})

test('the keys Help says for a mode are its entry’s, each the key that does it there', () => {
  const told = (mode: ModeName, instrument: Instrument = 'piano') =>
    keysHere(mode, at(mode, instrument)).map(
      ({ does, keys }) => `${does}: ${keys.join(', ')}`,
    )
  assert.deepEqual(told('notes'), [
    'A note: A to G',
    'A rest: 0',
    'Its length, and a dot: 3 to 7, .',
    'Sharp, flat: +, -',
    'A chord: the next notes stack: O',
    'Tie, slur: T, S',
    'Undo, redo: Ctrl+Z, Shift+U',
    'Find anything else: :',
  ])
  assert.deepEqual(told('lyrics'), [
    'The next note: Space',
    'Split a word: -',
    'Two words on a note: Shift+Space',
    'Next verse, and back: ↓, ↑',
    'All the words as text: Shift+Enter',
    'Keep it, and stop: Esc',
  ])
  // A staff has its own instrument's fingers, and a recorder's has none.
  assert.equal(told('fingers')[0], 'A finger: 1 to 5')
  assert.deepEqual(told('fingers', 'guitar').slice(0, 2), [
    'A fretting finger: 0 to 4',
    'A plucking finger: P to A',
  ])
  assert.deepEqual(told('fingers', 'recorder'), [
    'From note to note: ←, →',
    'Undo, redo: Ctrl+Z, Shift+U',
    'Find anything else: :',
  ])
  // With the arrows as the letters are, the keys told are those that work.
  assert.equal(
    keysHere('normal', { ...at('normal'), arrows: 'letters' })[1]?.keys.join(),
    'Shift+↑,Shift+↓',
  )

  // No entry names a key that does something else where it is told, and a
  // mode's entry has no more keys than are read at a glance.
  const stale: string[] = []
  for (const mode of MODES) {
    for (const instrument of INSTRUMENTS) {
      const where = at(mode, instrument)
      const shown = keysHere(mode, where).length
      assert.ok(shown > 0 && shown <= 8, `${mode}, ${instrument}`)
      const commands = (ENTRIES[mode].keys ?? [])
        .flatMap(({ runs }) => runs.flat())
        .map(commandById)
        .filter((command) => isOffered(asTool(command), where))
      for (const command of commands) {
        const [key] = keysOf(command)
        if (key === undefined || commandOn(key, where) !== command) {
          stale.push(`${mode}, ${instrument}: ${command.title}`)
        }
      }
    }
  }
  assert.deepEqual(stale, [])
})

test('Help’s search finds an entry by the words it has, whole or begun', () => {
  const found = (text: string) =>
    (Object.keys(ENTRIES) as HelpEntry[]).filter((entry) =>
      isFound(entry, text),
    )
  assert.deepEqual(found('setlist'), ['lists'])
  assert.deepEqual(found('soundf'), ['sounds'])
  assert.deepEqual(found('invite code'), ['place'])
  assert.deepEqual(found('Apple Pencil'), ['pages'])
  assert.deepEqual(found('hemidemisemiquaver'), [])
})

test('a field that asks opens with the answer in force', () => {
  const asked = (editor: Editor) =>
    ['title', 'composer', 'tempo'].map((typed) =>
      COMMANDS.find((command) => command.typed === typed)?.answered?.(editor),
    )
  const editor = editingOde()
  assert.deepEqual(asked(editor), ['Ode to Joy', 'Ludwig van Beethoven', '108'])
  const later = select(editor, eventOf(1, 0))
  assert.equal(asked(later)[2], '')
})

test('a pickup that a score read from pages starts with wants a look until it is passed', () => {
  const read = tiedToPages(odeToJoy())
  const withPickup = {
    ...read,
    measures: read.measures.map((meta, index) =>
      index === 0 ? { ...meta, pickup: true } : meta,
    ),
  }
  const layout = { pages: [] }
  assert.deepEqual(lines(withUnsureOfPages(read, layout)), [])
  const marked = withUnsureOfPages(withPickup, layout)
  assert.deepEqual(lines(marked), ['Pickup measure: notes may be misread.'])
  const there = stepIssue(setEditing(openScore(marked), true), 1)
  assert.deepEqual(lines(passIssue(there).score), [])
  // One that was passed before such measures were kept in the score stays
  // passed.
  assert.deepEqual(lines(withUnsureOfPages(withPickup, layout, [0])), [])
})

test('a pickup set by hand on a score read from pages is no issue', () => {
  const read = withUnsureOfPages(tiedToPages(odeToJoy()), { pages: [] })
  const shortened = rewritten(read, upper(0), oneLess)
  assert.deepEqual(lines(setPickup(shortened, 0, true)), [])
})

// A score with the first voice of one staff's measure written anew.
function rewritten(
  score: Score,
  at: { staff: number; measure: number },
  change: (events: Event[]) => Event[],
): Score {
  const voices = staffMeasureAt(score, { part: 0, ...at }).voices.map(
    (voice, index) => (index === 0 ? { events: change(voice.events) } : voice),
  )
  return {
    ...score,
    parts: score.parts.map((part, partIndex) => ({
      ...part,
      staves: part.staves.map((staff, staffIndex) => ({
        ...staff,
        measures: staff.measures.map((held, measure) =>
          partIndex === 0 && staffIndex === at.staff && measure === at.measure
            ? { ...held, voices }
            : held,
        ),
      })),
    })),
  }
}

const upper = (measure: number) => ({ staff: 0, measure })
const lower = (measure: number) => ({ staff: 1, measure })
const oneLess = (events: Event[]) => events.slice(0, -1)
const oneMore = (events: Event[]) => [...events, ...events.slice(0, 1)]

// An alto recorder score with G, A, B, and C as quarter notes in every
// measure, being edited.
function quarters(measures: number): Editor {
  const letters = Array.from({ length: measures }, () => 'GABC').join('')
  const typed = type(
    toggleNotes(blank(measures)),
    ...(letters.split('') as Step[]),
  )
  return keyed(typed, 'Escape')
}

function lines(score: Score): string[] {
  return issuesOf(score).map(({ says }) => says)
}

function fixes(score: Score): string[][] {
  return issuesOf(score).map((issue) =>
    fixesFor(issue, score).map(({ label }) => label),
  )
}

// The editor after the button that says this is pressed, of those under
// the issue looked at.
function pressed(editor: Editor, label: string): Editor {
  const issue = currentIssue(editor)
  assert.ok(issue)
  const fix = fixesFor(issue, editor.score).find((one) => one.label === label)
  assert.ok(fix, label)
  return fix.does(editor)
}

// A measure of each kind of issue, with a right one before them.
function everyKind(): Score {
  const at = (measure: number) => [{ part: 0, staff: 0, measure }]
  const { score } = quarters(8)
  const short = rewritten(score, upper(1), oneLess)
  const long = rewritten(short, upper(3), oneMore)
  const low = rewritten(long, upper(6), ([first, ...rest]) =>
    first
      ? [{ ...first, notes: [{ step: 'C', alter: 0, octave: 4 }] }, ...rest]
      : rest,
  )
  const read = markUnsure(low, at(2), 'page')
  const heard = markUnsure(read, at(4), 'take')
  const guessed = markUnsure(heard, at(5), 'guess')
  return setMeasureMeta(guessed, 7, { jump: 'ds' })
}

test('the issues are one list in the order of the music, each line saying what is wrong and where', () => {
  assert.deepEqual(lines(everyKind()), [
    'Measure 2: 3 beats, not 4.',
    'Measure 3: notes may be misread.',
    'Measure 4: 5 beats, not 4.',
    'Measure 5: a note may be misheard.',
    'Measure 6: the import added this chord.',
    'Measure 7: 1 note too low for the recorder.',
    'Measure 8: the D.S. has no segno before it.',
  ])
  assert.deepEqual(lines(quarters(8).score), [])
})

test('a To Coda that leads nowhere is an issue where it stands, with no jump in the score', () => {
  const { score } = quarters(3)
  assert.deepEqual(lines(setMeasureMeta(score, 1, { toCoda: true })), [
    'Measure 2: the To Coda has no coda sign after it.',
  ])
})

test('each issue offers what can be done about it, and last to leave it as it is', () => {
  assert.deepEqual(fixes(everyKind()), [
    ['Fill with rests', 'Make a pickup', 'Fine as written'],
    ['Fine as written'],
    ['Fine as written'],
    ['Fine as written'],
    ['Remove it', 'Keep it'],
    ['Up an octave', 'Fine as written'],
    ['Fine as written'],
  ])
})

// The issues a score has, having been read before it was changed, and
// what it has when nothing of an earlier reading is there to go by.
function linesAndAnew(score: Score): string[][] {
  return [lines(score), lines(structuredClone(score))]
}

test('the issues of a measure follow the time, the pickup, the instrument, and the signs around it, though the measure itself is as it was', () => {
  const { score } = quarters(4)
  const short = rewritten(score, upper(3), oneLess)
  const lastShort = ['Measure 4: 3 beats, not 4.']
  assert.deepEqual(linesAndAnew(short), [lastShort, lastShort])

  // In 3/4 from there on it is whole.
  const inThree = setTime(short, 3, { beats: 3, beatType: 4 })
  assert.deepEqual(linesAndAnew(inThree), [[], []])

  // A pickup of the one beat it lacks makes a whole measure with it.
  const cut = rewritten(short, upper(0), (events) => events.slice(0, 1))
  const firstShort = 'Measure 1: 1 beat, not 4.'
  const bothShort = [firstShort, ...lastShort]
  assert.deepEqual(linesAndAnew(cut), [bothShort, bothShort])
  assert.deepEqual(linesAndAnew(setPickup(cut, 0, true)), [[], []])

  // A soprano recorder cannot play the G, A, and B that an alto can.
  const onSoprano = {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      recorder: { size: 'soprano' as const, system: 'baroque' as const },
    })),
  }
  const tooLow = ['Measures 1 to 4: 12 notes too low for the recorder.']
  assert.deepEqual(linesAndAnew(onSoprano), [tooLow, tooLow])

  // A segno put before a D.S. gives it somewhere to go.
  const jumped = setMeasureMeta(score, 3, { jump: 'ds' })
  const nowhere = ['Measure 4: the D.S. has no segno before it.']
  assert.deepEqual(linesAndAnew(jumped), [nowhere, nowhere])
  const signed = setMeasureMeta(jumped, 1, { segno: true })
  assert.deepEqual(linesAndAnew(signed), [[], []])
})

test('measures in a row that are as short as one another are one line, which offers the time they add up to', () => {
  const { score } = quarters(4)
  const short = [1, 2, 3].reduce(
    (cut, measure) => rewritten(cut, upper(measure), oneLess),
    score,
  )
  assert.deepEqual(lines(short), ['Measures 2 to 4: 3 beats, not 4.'])
  assert.deepEqual(fixes(short), [
    ['Set 3/4 from here', 'Fill with rests', 'Fine as written'],
  ])
  const editor = stepIssue({ ...quarters(4), score: short }, 1)
  const set = pressed(editor, 'Set 3/4 from here')
  assert.deepEqual(lines(set.score), [])
  assert.equal(set.notice, 'No issues.')
  assert.deepEqual(lines(undo(set).score), lines(short))
})

test('the time that measures after a pickup add up to is set from the pickup on', () => {
  const { score } = quarters(3)
  const short = [1, 2].reduce(
    (cut, measure) => rewritten(cut, upper(measure), oneLess),
    setPickup(rewritten(score, upper(0), oneLess), 0, true),
  )
  assert.deepEqual(lines(short), ['Measures 1 to 2: 3 beats, not 4.'])
  const editor = stepIssue({ ...quarters(3), score: short }, 1)
  const set = pressed(editor, 'Set 3/4 from here')
  assert.deepEqual(
    set.score.measures.map(({ time }) => `${time.beats}/${time.beatType}`),
    ['3/4', '3/4', '3/4'],
  )
  assert.deepEqual(lines(set.score), [])
})

const FULL = { time: '4/4', right: 'qqqq', left: 'w' }
const SIXES = { right: '(ssssss) q h', left: 'w' }

test('groups printed with no figure are played as groups in every measure that this makes right, with one press that one Undo takes back', () => {
  const score = pageAsRead(
    FULL,
    SIXES,
    { right: 'rq (ssssss)(ssssss)(ssssss)', left: 'q q xx q xx q xx' },
    { right: '(eee) q h', left: 'w' },
    { right: 'h (ssssss) q', left: 'w' },
    { right: '(eee)(ssssss) h', left: 'w' },
    { right: '(eeee) q h', left: 'w' },
  )
  const sixes = [
    'Measure 2, right hand: 4.5 beats, not 4.',
    'Measure 3, right hand: 5.5 beats, not 4.',
    'Measure 3, left hand: 5 beats, not 4.',
    'Measure 5, right hand: 4.5 beats, not 4.',
  ]
  const others = [
    'Measure 4, right hand: 4.5 beats, not 4.',
    'Measure 6, right hand: 5 beats, not 4.',
    'Measure 7, right hand: 5 beats, not 4.',
  ]
  assert.deepEqual(lines(score).toSorted(), [...sixes, ...others].toSorted())
  assert.deepEqual(
    issuesOf(score).map((issue) => [
      issue.first + 1,
      fixesFor(issue, score).map(({ label }) => label),
    ]),
    [
      [2, ['Six to a beat, 3 measures', 'Fine as written']],
      [3, ['Six to a beat, 3 measures', 'Fine as written']],
      [3, ['Six to a beat, 3 measures', 'Fine as written']],
      [4, ['Three to a beat', 'Fine as written']],
      [5, ['Six to a beat, 3 measures', 'Fine as written']],
      [6, ['3 and 6 a beat', 'Fine as written']],
      [7, ['Fine as written']],
    ],
  )
  const editor = stepTo(score, sixes[0] ?? '')
  const played = pressed(editor, 'Six to a beat, 3 measures')
  assert.deepEqual(lines(played.score), others)
  assert.equal(played.notice, '3 measures changed. 3 issues left.')
  assert.deepEqual(writtenIn(played.score, 2), ['rq 18×s6', '4×q'])
  assert.deepEqual(undo(played).score, score)
})

test('a measure passed as fine is not played as groups with the others', () => {
  const score = pageAsRead(FULL, SIXES, FULL, SIXES)
  const first = 'Measure 2, right hand: 4.5 beats, not 4.'
  const passed = passIssue(stepTo(score, first))
  assert.deepEqual(fixes(passed.score), [['Six to a beat', 'Fine as written']])
  const played = pressed(stepIssue(passed, 1), 'Six to a beat')
  assert.deepEqual(writtenIn(played.score, 1), ['6×s q h', 'w'])
  assert.deepEqual(writtenIn(played.score, 3), ['6×s6 q h', 'w'])
})

test('an edit leaves what was found of the length of every other measure as it was', () => {
  const at = { ...upper(1), part: 0 }
  const short = rewritten(quarters(3).score, upper(1), oneLess)
  const found = wrongLength(short, at)
  assert.equal(found?.kind, 'short')
  const edited = rewritten(short, upper(2), oneLess)
  assert.equal(wrongLength(edited, at), found)
})

test('a measure whose groups are not sure leaves the others of its stretch theirs', () => {
  const sixes = { right: '(ssssss)(ssssss)(ssssss)(ssssss)' }
  const withRest = { right: 'rs (sssss)(ssssss)(ssssss)(ssssss)' }
  const score = pageAsRead(
    { ...sixes, time: '4/4' },
    sixes,
    withRest,
    sixes,
    sixes,
  )
  assert.deepEqual(fixes(score), [
    ['Six to a beat, 4 measures', 'Set 6/4 from here', 'Fine as written'],
    ['Fine as written'],
    ['Six to a beat, 4 measures', 'Set 6/4 from here', 'Fine as written'],
  ])
})

test('eighths that are no group in the file’s beams are not made one once the time signature is put right', () => {
  const three = { right: 'q q q', left: 'h.' }
  const oneTooMany = { right: 'q (ee) e q', left: 'h.' }
  const sixes = { right: '(ssssss) q q', left: 'h.' }
  const score = pageAsRead(
    { ...three, time: '4/4' },
    three,
    oneTooMany,
    three,
    sixes,
    three,
  )
  const most = 'Measures 1 to 5: most have 3 beats, not 4/4.'
  const right = pressed(stepTo(score, most), 'Make it 3/4')
  assert.deepEqual(fixes(right.score), [
    ['Fine as written'],
    ['Six to a beat', 'Fine as written'],
  ])
})

test('a time signature that no measure fits is one line, and one press makes it the time they add up to', () => {
  const three = { right: 'qqq', left: 'h.' }
  const score = pageAsRead(
    { time: '4/4', right: 'q', left: 'q' },
    three,
    three,
    three,
    { right: 'h', left: 'h' },
  )
  const says = 'Measures 1 to 4: all have 3 beats, not 4/4.'
  assert.deepEqual(lines(score), [says])
  assert.deepEqual(fixes(score), [['Make it 3/4', 'Fine as written']])
  const editor = stepTo(score, says)
  const made = pressed(editor, 'Make it 3/4')
  assert.deepEqual(lines(made.score), [])
  assert.equal(made.notice, 'No issues.')
  assert.deepEqual(undo(made).score, score)
  // Passed as fine, the measures are listed no more, one by one or all.
  assert.deepEqual(lines(passIssue(editor).score), [])
})

test('a measure that the right time signature leaves wrong keeps a line of its own', () => {
  const three = { right: 'qqq', left: 'h.' }
  const score = pageAsRead(
    { ...three, time: '4/4' },
    three,
    three,
    { right: 'h', left: 'h' },
    three,
  )
  assert.deepEqual(lines(score), [
    'Measures 1 to 4: most have 3 beats, not 4/4.',
    'Measure 3: 2 beats, not 4.',
  ])
})

test('a piano measure that is short in one hand names the hand, and one short in both does not', () => {
  const { score } = piano(2)
  const left = rewritten(score, lower(0), () => [
    { duration: { base: 'half', dots: 0 }, notes: [] },
  ])
  assert.deepEqual(lines(left), ['Measure 1, left hand: 2 beats, not 4.'])
  const both = rewritten(left, upper(0), () => [
    { duration: { base: 'half', dots: 0 }, notes: [] },
  ])
  assert.deepEqual(lines(both), ['Measure 1: 2 beats, not 4.'])
})

test('a last measure shortened by the pickup is no issue, and one shorter than that is', () => {
  const { score } = quarters(3)
  const pickup = setPickup(
    rewritten(score, upper(0), (e) => e.slice(0, 1)),
    0,
    true,
  )
  assert.deepEqual(lines(rewritten(pickup, upper(2), oneLess)), [])
  assert.deepEqual(lines(rewritten(pickup, upper(2), (e) => e.slice(0, 2))), [
    'Measure 2: 2 beats, not 4.',
  ])
})

// The score of `everyKind` with only its short and long measures, its low
// note, and its jump.
function fourIssues(): Editor {
  const score = everyKind()
  const unsure = issuesOf(score).filter(({ passes }) => passes.length === 0)
  const sure = unsure.reduce(
    (passed, issue) => passIssue(stepTo(passed, issue.says)).score,
    score,
  )
  return { ...quarters(8), score: sure }
}

// The editor gone to the line that says this.
function stepTo(score: Score, says: string): Editor {
  let editor: Editor = { ...quarters(8), score }
  while (currentIssue(editor)?.says !== says) editor = stepIssue(editor, 1)
  return editor
}

test('F8 and Enter walk a score with four issues down to none, saying how many are left', () => {
  const start = fourIssues()
  assert.equal(issuesOf(start.score).length, 4)
  const first = keyed(start, 'F8')
  assert.equal(first.notice, 'Issue 1 of 4. Enter: fine as written.')
  assert.equal(currentIssue(first)?.says, 'Measure 2: 3 beats, not 4.')
  assert.equal(keyed(first, 'Shift+F8').selection?.head.measure, 7)
  const second = keyed(first, 'Enter')
  assert.equal(second.notice, '3 issues left.')
  assert.equal(second.selection?.head.measure, 3)
  const third = keyed(second, 'Enter')
  assert.equal(third.notice, '2 issues left.')
  const fourth = keyed(third, 'Enter')
  assert.equal(fourth.notice, '1 issue left.')
  const none = keyed(fourth, 'Enter')
  assert.equal(none.notice, 'No issues.')
  assert.deepEqual(lines(none.score), [])
  assert.equal(keyed(none, 'F8').notice, 'No issues.')
  // Each Enter was one step, which Undo takes back.
  assert.deepEqual(lines(undo(none).score), [
    'Measure 8: the D.S. has no segno before it.',
  ])
})

test('while viewing, F8 goes to an issue and says nothing of Enter, which changes nothing', () => {
  const viewing = keyed(setEditing(fourIssues(), false), 'F8')
  assert.equal(viewing.notice, 'Issue 1 of 4.')
  assert.equal(passIssue(viewing).notice, 'Viewing. E to edit.')
  assert.equal(issuesOf(passIssue(viewing).score).length, 4)
})

test('a short measure is filled with a rest in one step, and what was passed as fine is an issue again once it changes', () => {
  const first = keyed(fourIssues(), 'F8')
  const filled = pressed(first, 'Fill with rests')
  assert.deepEqual(written(filled.score, 1), [
    'G4:quarter',
    'A4:quarter',
    'B4:quarter',
    'r:quarter',
  ])
  assert.equal(filled.notice, '3 issues left.')
  assert.equal(issuesOf(undo(filled).score).length, 4)
  const passed = keyed(first, 'Enter')
  const shorter = rewritten(passed.score, upper(1), oneLess)
  const changed = commit(passed, shorter, {})
  assert.equal(lines(changed.score)[0], 'Measure 2: 2 beats, not 4.')
})

test('the list is worked out once for a score, so moving in the score costs nothing', () => {
  const editor = fourIssues()
  assert.equal(
    issuesOf(keyed(editor, 'ArrowRight').score),
    issuesOf(editor.score),
  )
})

// Four measures of quarters, being viewed, with a note of the second selected.
function fourOfQuarters(): Editor {
  const letters = [...'cdefgabcdefgabcd']
  const editor = keyed(blank(4), 'n', ...letters, 'Escape')
  return select(setEditing(editor, false), eventOf(1, 1))
}

// What repeating starts with, and then each change made as the app makes it.
function repeating(
  editor: Editor,
  ...changes: ((editor: Editor) => Editor)[]
): Editor {
  setEditor(editor)
  for (const change of [startRepeating, ...changes]) update(change)
  const changed = getEditor()
  setEditor(undefined)
  return changed
}

// The measures the passage goes from and to, each with its beat.
function passageIn({ passage }: Editor) {
  assert.ok(passage)
  const { first, from, last, to } = passage
  return {
    from: [first, from / TICKS_PER_QUARTER],
    to: [last, to === 'end' ? to : to / TICKS_PER_QUARTER],
  }
}

function selectOn(editor: Editor): Editor {
  return move(editor, 'right', true)
}

function selectBack(editor: Editor): Editor {
  return move(editor, 'left', true)
}

test('with one note selected its measure repeats, and is selected while viewing alone', () => {
  const viewing = repeating(fourOfQuarters())
  assert.deepEqual(passageIn(viewing), { from: [1, 0], to: [1, 'end'] })
  assert.deepEqual(viewing.selection, {
    anchor: eventOf(1, 0),
    head: eventOf(1, 3),
    by: 'app',
  })
  const normal = setEditing(fourOfQuarters(), true)
  for (const editing of [normal, keyed(normal, 'n'), keyed(normal, 'f')]) {
    const still = repeating(editing)
    assert.deepEqual(passageIn(still), { from: [1, 0], to: [1, 'end'] })
    assert.deepEqual(still.selection, editing.selection)
  }
  const [longer] = passagesDrawnTo(repeating(normal), 2, 'end')
  assert.ok(longer)
  const drawn = repeating(normal, (now) => changePassage(now, longer, 'end'))
  assert.deepEqual(passageIn(drawn), { from: [1, 0], to: [2, 1] })
  assert.deepEqual(drawn.selection, normal.selection)
})

test('the one note repeating began from while viewing is selected again when that ends or editing begins, unless something else was selected', () => {
  const start = fourOfQuarters()
  const edit = (editor: Editor) => setEditing(editor, true)
  for (const changes of [
    [endRepeating],
    [selectOn, endRepeating],
    [edit],
    [edit, endRepeating],
  ]) {
    const { selection } = repeating(start, ...changes)
    assert.deepEqual(selection, {
      anchor: eventOf(1, 1),
      head: eventOf(1, 1),
      by: 'person',
    })
  }
  const other = (editor: Editor) => select(editor, eventOf(3, 0))
  assert.deepEqual(repeating(start, other, selectOn, edit).selection, {
    anchor: eventOf(3, 0),
    head: eventOf(3, 1),
    by: 'person',
  })
  // Several notes selected by hand are not one of them after it.
  const several = select(start, eventOf(1, 3), true)
  assert.deepEqual(
    repeating(several, endRepeating).selection,
    several.selection,
  )
})

test('a change of mode leaves the passage as it is', () => {
  const third = select(setEditing(fourOfQuarters(), true), eventOf(1, 2))
  const measures = moveMeasure(keyed(third, 'm'), 1, true)
  for (const change of [
    (editor: Editor) => setEditing(editor, false),
    toNormal,
  ]) {
    assert.deepEqual(passageIn(repeating(measures, change)), {
      from: [1, 0],
      to: [2, 'end'],
    })
  }
})

test('selected notes repeat from the first to the end of the last, whichever way they were selected, and selected measures whole', () => {
  const notes = select(fourOfQuarters(), eventOf(0, 3), true)
  assert.deepEqual(passageIn(repeating(notes)), { from: [0, 3], to: [1, 2] })
  const measure = keyed(setEditing(fourOfQuarters(), true), 'm')
  const measures = moveMeasure(measure, 1, true)
  assert.deepEqual(passageIn(repeating(measures)), {
    from: [1, 0],
    to: [2, 'end'],
  })
})

test('the passage grows and shrinks with the selection, and stays while one other note is selected', () => {
  const start = fourOfQuarters()
  const grown = repeating(start, selectOn, selectOn)
  assert.deepEqual(passageIn(grown), { from: [1, 0], to: [2, 2] })
  const shrunk = repeating(start, selectBack, selectBack, selectBack)
  assert.deepEqual(passageIn(shrunk), { from: [1, 0], to: [1, 1] })
  const elsewhere = repeating(start, (editor) => select(editor, eventOf(3, 2)))
  assert.deepEqual(passageIn(elsewhere), { from: [1, 0], to: [1, 'end'] })
  const others = repeating(
    start,
    (editor) => select(editor, eventOf(3, 0)),
    selectOn,
  )
  assert.deepEqual(passageIn(others), { from: [3, 0], to: [3, 2] })
})

test('an end of the passage is drawn to a note of the voice or a barline, and never past the other end', () => {
  const editor = repeating(fourOfQuarters())
  const ends = passagesDrawnTo(editor, 2, 'end')
  assert.deepEqual(
    ends.map((passage) => passageIn({ ...editor, passage }).to),
    [
      [2, 1],
      [2, 2],
      [2, 3],
      [2, 'end'],
    ],
  )
  const [, toSecondNote] = ends
  assert.ok(toSecondNote)
  const longer = repeating(editor, (now) =>
    changePassage(now, toSecondNote, 'end'),
  )
  assert.deepEqual(passageIn(longer), { from: [1, 0], to: [2, 2] })
  // The keys go on from the end that was drawn.
  assert.deepEqual(longer.selection?.head, eventOf(2, 1))
  assert.deepEqual(passagesDrawnTo(longer, 3, 'start'), [])
  assert.deepEqual(
    passagesDrawnTo(longer, 2, 'start').map(
      (passage) => passageIn({ ...longer, passage }).from,
    ),
    [
      [2, 0],
      [2, 1],
    ],
  )
  const measures = repeating(
    select(keyed(setEditing(editor, true), 'm'), eventOf(1, 0)),
  )
  assert.deepEqual(
    passagesDrawnTo(measures, 2, 'end').map(
      (passage) => passageIn({ ...measures, passage }).to,
    ),
    [[2, 'end']],
  )
})

test('a passage is no part of the score or of undo, and keeps to the measures that are left', () => {
  const start = setEditing(fourOfQuarters(), true)
  const editor = repeating(select(start, eventOf(3, 1)))
  assert.equal(editor.score, start.score)
  assert.equal(editor.past.length, start.past.length)
  const shorter = repeating(select(start, eventOf(3, 1)), removeMeasures)
  assert.equal(shorter.score.measures.length, 3)
  assert.deepEqual(passageIn(shorter), { from: [2, 0], to: [2, 'end'] })
  const undone = repeating(select(start, eventOf(2, 1)), remove, undo)
  assert.equal(undone.score, start.score)
  assert.deepEqual(passageIn(undone), { from: [2, 0], to: [2, 'end'] })
})

test('a passage stays on its music when measures are added or deleted before it or in it, and when that is undone and done again', () => {
  const start = setEditing(fourOfQuarters(), true)
  const at = (measure: number) => (editor: Editor) =>
    select(editor, eventOf(measure, 0))
  const before = (editor: Editor) => addMeasure(editor, 'before')
  const after = (editor: Editor) => addMeasure(editor, 'after')
  // The second and third measures repeat, with a slur into them.
  const slurred = slur(
    select(select(start, eventOf(0, 3)), eventOf(1, 0), true),
  )
  const run = select(select(slurred, eventOf(1, 0)), eventOf(2, 3), true)
  const ends = (...changes: ((editor: Editor) => Editor)[]) => {
    const { from, to } = passageIn(repeating(run, ...changes))
    return [from[0], to[0]]
  }
  assert.deepEqual(ends(at(0), before), [2, 3])
  assert.deepEqual(ends(at(1), before), [2, 3])
  assert.deepEqual(ends(at(1), after), [1, 3])
  assert.deepEqual(ends(at(2), after), [1, 2])
  assert.deepEqual(ends(at(0), removeMeasures), [0, 1])
  assert.deepEqual(ends(at(1), removeMeasures), [1, 1])
  assert.deepEqual(ends(at(3), removeMeasures), [1, 2])
  assert.deepEqual(ends(at(0), before, undo), [1, 2])
  assert.deepEqual(ends(at(0), before, undo, redo), [2, 3])
  assert.deepEqual(ends(at(0), removeMeasures, undo), [1, 2])
})

test('Undo of a deleted passage, or of a part of one, brings it back while it repeats, and not over one that was changed since', () => {
  const start = setEditing(fourOfQuarters(), true)
  const last = select(start, eventOf(3, 1))
  const whole = { from: [3, 0], to: [3, 'end'] }
  assert.deepEqual(passageIn(repeating(last, removeMeasures, undo)), whole)
  assert.deepEqual(
    passageIn(repeating(last, removeMeasures, removeMeasures, undo, undo)),
    whole,
  )
  const run = select(select(start, eventOf(2, 0)), eventOf(3, 1), true)
  const at = (measure: number) => (editor: Editor) =>
    select(editor, eventOf(measure, 0))
  assert.deepEqual(passageIn(repeating(run, at(3), removeMeasures, undo)), {
    from: [2, 0],
    to: [3, 2],
  })
  const changed = repeating(last, removeMeasures, at(0), selectOn, undo)
  assert.deepEqual(passageIn(changed), { from: [0, 0], to: [0, 2] })
})

function figuresOf(editor: Editor, event: number) {
  const { arpeggio, tremolo, tremoloToNext, glissando } = eventAt(
    editor.score,
    eventOf(0, event),
  )
  return [arpeggio, tremolo, tremoloToNext, glissando]
}

test('an arpeggio, a tremolo, a tremolo between two notes, and a glissando are typed by name, and each goes when it is typed again or with no strokes', () => {
  const written = type(toggleNotes(blank()), 'G', 'A', 'B')
  const note = select(keyed(written, 'Escape'), eventOf(0, 0))
  const up = typedLine(note, 'arpeggio')
  assert.deepEqual(figuresOf(up, 0), ['up', undefined, undefined, undefined])
  const down = typedLine(up, 'Arpeggio Down')
  assert.deepEqual(figuresOf(down, 0), [
    'down',
    undefined,
    undefined,
    undefined,
  ])
  assert.deepEqual(figuresOf(typedLine(down, 'arpeggio down'), 0), [
    undefined,
    undefined,
    undefined,
    undefined,
  ])
  const struck = typedLine(note, 'tremolo 3')
  assert.deepEqual(figuresOf(struck, 0), [undefined, 3, undefined, undefined])
  assert.equal(readLine('tremolo', struck).run?.answer, '')
  const between = typedLine(struck, 'between 2')
  assert.deepEqual(figuresOf(between, 0), [undefined, undefined, 2, undefined])
  assert.deepEqual(figuresOf(typedLine(between, 'between'), 0), [
    undefined,
    undefined,
    undefined,
    undefined,
  ])
  assert.deepEqual(figuresOf(typedLine(struck, 'tremolo'), 0), [
    undefined,
    undefined,
    undefined,
    undefined,
  ])
  const straight = typedLine(note, 'glissando')
  assert.deepEqual(figuresOf(straight, 0), [
    undefined,
    undefined,
    undefined,
    'straight',
  ])
  const wavy = typedLine(straight, 'wavy glissando')
  assert.deepEqual(figuresOf(wavy, 0), [
    undefined,
    undefined,
    undefined,
    'wavy',
  ])
  assert.deepEqual(figuresOf(typedLine(wavy, 'wavy glissando'), 0), [
    undefined,
    undefined,
    undefined,
    undefined,
  ])
  assert.equal(undo(straight).score, note.score)
})

test('an arpeggio, a tremolo, or a glissando that cannot be written says why, and changes nothing', () => {
  const written = keyed(type(toggleNotes(blank()), 'G', 'A'), '0')
  const said = (editor: Editor, text: string) => readLine(text, editor).says
  const rest = select(keyed(written, 'Escape'), eventOf(0, 2))
  assert.equal(said(rest, 'arpeggio'), 'An arpeggio sign goes before a chord.')
  assert.equal(said(rest, 'tremolo 2'), 'A tremolo goes on a note.')
  const last = select(rest, eventOf(0, 1))
  assert.equal(said(last, 'tremolo 4'), 'A tremolo has 1, 2, or 3 strokes.')
  assert.equal(
    said(last, 'between 2'),
    'A tremolo goes between two halves, quarters, or eighths.',
  )
  assert.equal(said(last, 'glissando'), 'A glissando leads to the next note.')
})

test('a copied note is pasted with its arpeggio sign and its tremolo, and keeps them when it is moved up a step', () => {
  const written = type(toggleNotes(blank()), 'G', 'A')
  const first = select(keyed(written, 'Escape'), eventOf(0, 0))
  const marked = typedLine(typedLine(first, 'arpeggio down'), 'tremolo 2')
  const pasted = paste(select(copy(marked), eventOf(0, 1)))
  assert.deepEqual(figuresOf(pasted, 1), ['down', 2, undefined, undefined])
  const moved = keyed(pasted, 'Shift+K')
  assert.notDeepEqual(
    eventAt(moved.score, eventOf(0, 1)).notes,
    eventAt(pasted.score, eventOf(0, 1)).notes,
  )
  assert.deepEqual(figuresOf(moved, 1), ['down', 2, undefined, undefined])
})

// A guitar's quarter notes with the first selected, in Normal.
function picking(...steps: Step[]): Editor {
  const typed = type(toggleNotes(guitar()), ...steps)
  return select(keyed(typed, 'Escape'), eventOf(0, 0))
}

function legatoOf(editor: Editor, event: number) {
  return eventAt(editor.score, eventOf(0, event)).notes[0]?.legato
}

test('a hammer-on, a pull-off, and a slide are typed by name on a guitar, each in place of the one there, and go when typed again', () => {
  const up = typedLine(picking('C', 'D', 'C'), 'hammer')
  assert.equal(legatoOf(up, 0), 'hammerOn')
  const slid = typedLine(up, 'slide')
  assert.equal(legatoOf(slid, 0), 'slide')
  assert.equal(legatoOf(typedLine(slid, 'slide'), 0), undefined)
  const down = typedLine(select(up, eventOf(0, 1)), 'pull')
  assert.deepEqual(
    [legatoOf(down, 0), legatoOf(down, 1)],
    ['hammerOn', 'pullOff'],
  )
  // Over a selection, each goes on the notes it can go from.
  const all = typedLine(
    select(select(slid, eventOf(0, 0)), eventOf(0, 2), true),
    'hammer',
  )
  assert.deepEqual(
    [legatoOf(all, 0), legatoOf(all, 1)],
    ['hammerOn', undefined],
  )
})

test('a hammer-on, a pull-off, or a slide that cannot be made says why, and changes nothing', () => {
  const said = (editor: Editor, text: string) => readLine(text, editor).says
  const falling = picking('D', 'C')
  assert.equal(
    said(falling, 'hammer'),
    'The next note is no higher. Try “pull”.',
  )
  const rising = picking('C', 'D')
  assert.equal(said(rising, 'pull'), 'The next note is no lower. Try “hammer”.')
  const last = select(rising, eventOf(0, 1))
  assert.equal(said(last, 'slide'), 'A slide leads to the next note.')
  const twoStrings = pickOnNeck(
    select(
      pickOnNeck(picking('A', 'D'), A3_ON_THIRD, (note) => !note.string),
      eventOf(0, 1),
    ),
    D4_ON_SECOND,
    (note) => !note.string,
  )
  assert.equal(
    said(select(twoStrings, eventOf(0, 0)), 'hammer'),
    'A hammer-on needs both notes on one string.',
  )
  const onPiano = select(
    keyed(type(toggleNotes(blank()), 'C', 'D'), 'Escape'),
    eventOf(0, 0),
  )
  assert.equal(said(onPiano, 'hammer'), '“Hammer-on” is for a guitar staff.')
})

test('a slide into a note or off it is typed with the way the pitch goes, goes when typed again, and an open string has none', () => {
  const note = picking('D', 'E')
  const into = typedLine(note, 'slide in up')
  const both = typedLine(into, 'slide out down')
  const [slid] = eventAt(both.score, eventOf(0, 0)).notes
  assert.deepEqual([slid?.slideIn, slid?.slideOut], ['up', 'down'])
  const from = typedLine(both, 'slide in down')
  assert.equal(eventAt(from.score, eventOf(0, 0)).notes[0]?.slideIn, 'down')
  const off = typedLine(from, 'slide in down')
  assert.equal(eventAt(off.score, eventOf(0, 0)).notes[0]?.slideIn, undefined)
  // E is the open first string.
  assert.equal(
    readLine('slide in up', select(note, eventOf(0, 1))).says,
    'An open string has no slide.',
  )
})

test('a bend is typed by how far it goes, with a release or before its note, shows how it was typed, and goes with nothing after the word', () => {
  const note = picking('D', 'E')
  const bendOf = (editor: Editor) =>
    eventAt(editor.score, eventOf(0, 0)).notes[0]?.bend
  const typed = [
    'full',
    '1/2 release',
    'pre quarter',
    'Pre 1 1/2 Release',
    'pre',
  ]
  assert.deepEqual(
    typed.map((answer) => bendOf(typedLine(note, `bend ${answer}`))),
    [
      { by: 2 },
      { by: 1, released: true },
      { by: 0.5, before: true },
      { by: 3, before: true, released: true },
      { by: 2, before: true },
    ],
  )
  const bent = typedLine(note, 'bend pre half release')
  assert.equal(bendTyped(bent), 'pre 1/2 release')
  for (const amount of ['1/4', '1/2', 'full', '1 1/2', '2']) {
    assert.equal(bendTyped(typedLine(note, `bend ${amount}`)), amount)
  }
  assert.equal(bendOf(typedLine(bent, 'bend')), undefined)
  const said = (editor: Editor, text: string) => readLine(text, editor).says
  assert.equal(said(note, 'bend up'), 'A bend is “full”, “1/2”, or “1/4”.')
  assert.equal(
    said(select(note, eventOf(0, 1)), 'bend full'),
    'An open string is not bent.',
  )
  // It is copied with its note, and moved with it.
  const pasted = keyed(paste(select(copy(bent), eventOf(0, 2))), 'Shift+K')
  assert.deepEqual(eventAt(pasted.score, eventOf(0, 2)).notes[0]?.bend, {
    by: 1,
    before: true,
    released: true,
  })
})

test('a hammer-on is copied with both its notes and moved with them, and goes, with a word, when its next note is put on another string or deleted', () => {
  const up = typedLine(picking('C', 'D'), 'hammer')
  const both = select(select(up, eventOf(0, 0)), eventOf(0, 1), true)
  const pasted = paste(select(copy(both), eventOf(0, 2)))
  assert.equal(legatoOf(pasted, 2), 'hammerOn')
  assert.equal(pasted.notice, undefined)
  const moved = keyed(both, 'Shift+K')
  assert.equal(legatoOf(moved, 0), 'hammerOn')
  assert.equal(moved.notice, undefined)

  const gone = 'A hammer-on with no note to reach was removed.'
  const second = select(up, eventOf(0, 1))
  const onThird = { ...D4_ON_SECOND, string: 3, fret: 7 }
  // The note is put on the third string beside itself, and deleted where it
  // was, as a note is moved to another string.
  const onBoth = pickOnNeck(second, onThird, (note) => note.string === 3)
  assert.equal(legatoOf(onBoth, 0), 'hammerOn')
  const across = removePicked(onBoth, {
    at: eventOf(0, 1),
    place: 0,
    note: { ...D4_ON_SECOND },
  })
  assert.deepEqual(eventAt(across.score, eventOf(0, 1)).notes, [onThird])
  assert.equal(legatoOf(across, 0), undefined)
  assert.equal(across.notice, gone)
  const deleted = keyed(second, 'Backspace')
  assert.equal(legatoOf(deleted, 0), undefined)
  assert.equal(deleted.notice, gone)
})

test('a guitar’s note pressed at its pitch on another string too is plucked and bent there as it was, with no finger', () => {
  const picked = {
    ...D4_ON_SECOND,
    finger: 3,
    pluck: 'i',
    bend: { by: 2 },
  } as const
  const editor = insertNotes(guitar(), [picked], 'guitar')
  const onThird = { ...D4_ON_SECOND, string: 3, fret: 7 }
  const both = pickOnNeck(
    select(editor, eventOf(0, 0)),
    onThird,
    (note) => note.string === 3,
  )
  assert.deepEqual(eventAt(both.score, eventOf(0, 0)).notes, [
    picked,
    { ...onThird, pluck: 'i', bend: { by: 2 } },
  ])
})

test('a staccatissimo, a breath mark, and a caesura are typed by name, go when typed again, and a breath mark goes after no rest', () => {
  const written = keyed(type(toggleNotes(blank()), 'G'), '0')
  const note = select(keyed(written, 'Escape'), eventOf(0, 0))
  const marksOf = (editor: Editor) => {
    const { articulations, breakAfter } = eventAt(editor.score, eventOf(0, 0))
    return [articulations, breakAfter]
  }
  const wedged = typedLine(note, 'staccatissimo')
  assert.deepEqual(marksOf(wedged), [['staccatissimo'], undefined])
  assert.deepEqual(marksOf(typedLine(wedged, 'staccatissimo')), [
    undefined,
    undefined,
  ])
  const breathed = typedLine(note, 'breath')
  assert.deepEqual(marksOf(breathed), [undefined, 'breath'])
  const cut = typedLine(breathed, 'caesura')
  assert.deepEqual(marksOf(cut), [undefined, 'caesura'])
  assert.deepEqual(marksOf(typedLine(cut, 'caesura')), [undefined, undefined])
  const rest = select(note, eventOf(0, 1))
  assert.equal(
    readLine('breath', rest).says,
    'A breath mark or a caesura goes after a note.',
  )
})

test('words are typed over a note or under it, go with it when it is pasted and moved, and go with nothing typed', () => {
  const written = type(toggleNotes(blank()), 'G', 'A')
  const first = select(keyed(written, 'Escape'), eventOf(0, 0))
  const wordsOf = (editor: Editor, event: number) => {
    const { words, wordsBelow } = eventAt(editor.score, eventOf(0, event))
    return [words, wordsBelow]
  }
  const over = typedLine(first, 'text pizz.')
  assert.deepEqual(wordsOf(over, 0), ['pizz.', undefined])
  const under = typedLine(over, 'expression dolce')
  assert.deepEqual(wordsOf(under, 0), ['dolce', true])
  const pasted = paste(select(copy(under), eventOf(0, 1)))
  assert.deepEqual(wordsOf(pasted, 1), ['dolce', true])
  assert.deepEqual(wordsOf(keyed(pasted, 'Shift+K'), 1), ['dolce', true])
  const gone = typedLine(under, 'expression')
  assert.deepEqual(wordsOf(gone, 0), [undefined, undefined])
  assert.equal(readLine('text', gone).says, 'No words are at this note.')
})

test('words that spell a mark are refused with what writes the mark, and words that only speak of speed are written', () => {
  const written = type(toggleNotes(blank()), 'G', 'A')
  const first = select(keyed(written, 'Escape'), eventOf(0, 0))
  for (const [typed, says] of [
    ['sfz', '“sfz” is a dynamic. “:sfz” writes it.'],
    ['Ped.', '“Ped.” is a pedal mark. Only a piano has one.'],
    ['8va', '“8va” is an octave line. “:8va” writes it.'],
    ['loco', '“loco” is the end of an octave line. “:8va” writes it.'],
    ['D.C.  al Fine', '“D.C. al Fine” is a jump. “:D.C. al Fine” writes it.'],
    ['fine', '“fine” is a jump. “:Fine” writes it.'],
    ['to Coda', '“to Coda” is a jump. “:To Coda” writes it.'],
    ['rit.', '“rit.” is a tempo mark. “:tempo rit.” writes it.'],
  ] as const) {
    for (const command of ['text', 'expression']) {
      const line = readLine(`${command} ${typed}`, first)
      assert.equal(line.says, says)
      assert.equal(line.run, undefined)
    }
    // What the refusal names writes the mark.
    const named = /“:([^”]+)”/.exec(says)?.[1]
    if (named) assert.ok(readLine(named, first).run, named)
  }
  const piano = select(accompanied(), eventOf(0, 0))
  assert.equal(
    readLine('text *', piano).says,
    '“*” is a pedal mark. Shift+P in Edit writes it.',
  )
  for (const only of ['slow vibrato', 'cresc.']) {
    const { words } = eventAt(
      typedLine(first, `text ${only}`).score,
      eventOf(0, 0),
    )
    assert.equal(words, only)
  }
})

test('a rehearsal mark is typed over the selected measure, and goes with nothing typed', () => {
  const written = type(toggleNotes(blank()), 'G', 'A')
  const first = select(keyed(written, 'Escape'), eventOf(0, 0))
  const lettered = typedLine(first, 'rehearsal A')
  assert.equal(lettered.score.measures[0]?.rehearsal, 'A')
  const gone = typedLine(lettered, 'rehearsal')
  assert.equal(gone.score.measures[0]?.rehearsal, undefined)
  assert.equal(
    readLine('rehearsal', gone).says,
    'This measure has no rehearsal mark.',
  )
})

test('parentheses, a larger head, and a circle are typed for the picked note of a chord or for all of it, and go when typed again', () => {
  const written = keyed(type(toggleNotes(piano()), 'C'), 'Escape')
  const chord = {
    ...written,
    score: addNote(written.score, eventOf(0, 0), {
      step: 'E',
      alter: 0,
      octave: 4,
    }),
  }
  const flagsOf = (editor: Editor) =>
    eventAt(editor.score, eventOf(0, 0)).notes.map(
      ({ inParentheses, broughtOut, fingerCircled }) => [
        inParentheses,
        broughtOut,
        fingerCircled,
      ],
    )
  const none = [undefined, undefined, undefined]
  const whole = select(chord, eventOf(0, 0))
  const both = typedLine(whole, 'parentheses')
  assert.deepEqual(flagsOf(both), [
    [true, undefined, undefined],
    [true, undefined, undefined],
  ])
  assert.deepEqual(flagsOf(typedLine(both, 'parentheses')), [none, none])
  const lowest = keyed(whole, ',')
  const out = typedLine(lowest, 'bring out')
  assert.equal(flagsOf(out).filter((flags) => flags[1]).length, 1)
  assert.equal(
    readLine('circle', whole).says,
    'The selected notes have no finger to circle.',
  )
  const ringed = typedLine(typedLine(whole, 'finger 1'), 'circle')
  assert.deepEqual(flagsOf(ringed), [[undefined, undefined, true], none])
  const rest = select(chord, eventOf(0, 1))
  assert.equal(
    readLine('parentheses', rest).says,
    'Parentheses go round a note.',
  )
  assert.equal(readLine('bring out', rest).says, 'Only a note is brought out.')
})

// The events of a measure's first voice: a slash on a beat as '/ quarter',
// one in a rhythm as 'x quarter', and else the notes and the length.
function slashesIn({ score }: Editor, measure = 0): string[] {
  return voiceAt(score, eventOf(measure, 0)).events.map(
    ({ slash, notes, duration }) => {
      const heads = notes.map(({ step }) => step).join('') || 'r'
      const kind = slash === 'beat' ? '/' : 'x'
      return `${slash ? kind : heads} ${duration.base}`
    },
  )
}

test('slashes on the beat are typed for the selected notes, and typed again give the notes back, which Redo makes slashes', () => {
  const written = fourQuarters()
  const two = selectOn(select(written, eventOf(0, 0)))
  const slashed = typedLine(two, 'slashes')
  assert.deepEqual(slashesIn(slashed), [
    '/ quarter',
    '/ quarter',
    'E quarter',
    'F quarter',
  ])
  assert.deepEqual(undo(slashed).score, written.score)
  const again = typedLine(slashed, 'slashes')
  assert.deepEqual(again.score, written.score)
  assert.deepEqual(redo(again).score, slashed.score)
})

test('slashes are marked as on only while the notes that were there are known: until another change, for all of them, and not in a score just opened', () => {
  const onBeats = commandTitled('Slashes on the beat')
  const inRhythm = commandTitled('Slashes in this rhythm')
  const says = 'Already slashes. Delete makes rests of them.'
  const two = selectOn(select(fourQuarters(), eventOf(0, 0)))
  for (const [command, typed] of [
    [onBeats, 'slashes'],
    [inRhythm, 'rhythm slashes'],
  ] as const) {
    assert.equal(command.isInForce?.(two), false)
    const slashed = typedLine(two, typed)
    assert.equal(command.isInForce?.(slashed), true)
    // Gone from and come back to, they are still what was changed last.
    const cameBack = selectOn(select(slashed, eventOf(0, 0)))
    assert.equal(command.isInForce?.(cameBack), true)

    const one = select(slashed, eventOf(0, 0))
    const changed = selectOn(select(typedLine(one, 'f'), eventOf(0, 0)))
    const opened = selectOn({
      ...select(openScore(slashed.score), eventOf(0, 0)),
      mode: { name: 'normal' },
    })
    for (const unknown of [one, changed, opened]) {
      assert.equal(command.isInForce?.(unknown), false)
      assert.deepEqual(readLine(typed, unknown), { says })
    }
  }
})

test('a long note made slashes on the beat stays selected to its last beat, and part of a beat is refused', () => {
  const { score } = setDuration(fourQuarters().score, eventOf(0, 0), {
    base: 'half',
    dots: 0,
  })
  const start = select({ ...fourQuarters(), score }, eventOf(0, 0))
  const slashed = typedLine(start, 'slashes')
  assert.deepEqual(slashed.selection, {
    anchor: eventOf(0, 0),
    head: eventOf(0, 1),
    by: 'person',
  })
  const short = keyed(select(fourQuarters(), eventOf(0, 0)), '4')
  const says = 'Slashes go on whole beats. This starts or ends inside one.'
  assert.deepEqual(readLine('slashes', short), { says })
  // Three quarters and an eighth, as an import can leave a measure.
  const uneven = structuredClone(fourQuarters().score)
  eventAt(uneven, eventOf(0, 3)).duration = { base: 'eighth', dots: 0 }
  const all = keyed(
    select({ ...fourQuarters(), score: uneven }, eventOf(0, 0)),
    'm',
  )
  assert.deepEqual(readLine('slashes', all), { says })
})

test('slashes on the beat are refused where a beat has two chord names, and slashes in the rhythm keep both', () => {
  const eighths = type(setBase(toggleNotes(blank()), 'eighth'), 'C', 'D')
  const first = select(keyed(eighths, 'Escape'), eventOf(0, 0))
  const named = {
    ...first,
    score: setChordSymbol(
      setChordSymbol(first.score, eventOf(0, 0), 'C'),
      eventOf(0, 1),
      'G',
    ),
  }
  const measure = keyed(named, 'm')
  assert.deepEqual(readLine('slashes', measure), {
    says: 'A beat in measure 1 has two chord names. “rhythm slashes” keeps them.',
  })
  const { score } = typedLine(measure, 'rhythm slashes')
  assert.equal(eventAt(score, eventOf(0, 0)).chordSymbol, 'C')
  assert.equal(eventAt(score, eventOf(0, 1)).chordSymbol, 'G')
})

test('a measure’s notes become slashes in their rhythm, the same measure slashes on the beat, and each typed again gives back what was there', () => {
  const measure = keyed(select(fourQuarters(), eventOf(0, 0)), 'm')
  const inRhythm = typedLine(measure, 'rhythm slashes')
  const x = ['x quarter', 'x quarter', 'x quarter', 'x quarter']
  assert.deepEqual(slashesIn(inRhythm), x)
  const onBeats = typedLine(inRhythm, 'slashes')
  assert.deepEqual(slashesIn(onBeats), [
    '/ quarter',
    '/ quarter',
    '/ quarter',
    '/ quarter',
  ])
  assert.deepEqual(slashesIn(typedLine(onBeats, 'slashes')), x)
  assert.deepEqual(slashesIn(typedLine(inRhythm, 'rhythm slashes')), [
    'C quarter',
    'D quarter',
    'E quarter',
    'F quarter',
  ])
  const pasted = paste(keyed(copy(inRhythm), 'l'))
  assert.deepEqual(slashesIn(pasted, 1), x)
})

test('a slash is counted as one, is no note to move or to finger, and is taken by Delete and by a letter typed over it', () => {
  const two = selectOn(select(fourQuarters(), eventOf(0, 0)))
  const slashed = typedLine(two, 'rhythm slashes')
  assert.equal(
    selectingInWords(selectOn(slashed), 'keys')?.count,
    '1 note and 2 slashes',
  )
  assert.equal(pitchSteps(slashed, 1).notice, 'A slash has no pitch to change.')
  const one = select(slashed, eventOf(0, 0))
  assert.equal(readLine('finger 1', one).says, 'A slash has no finger.')
  assert.equal(slashesIn(keyed(one, 'Delete'))[0], 'r quarter')
  const typedOver = type(toggleNotes(one), 'G')
  assert.deepEqual(slashesIn(typedOver), [
    'G quarter',
    'x quarter',
    'E quarter',
    'F quarter',
  ])
})

test('a part is called by its instrument, and by its number too where another has the same', () => {
  const score = odeToJoy()
  const [piano] = score.parts
  assert.ok(piano)
  const recorder: Part = { ...piano, instrument: 'recorder' }
  const parts = [piano, recorder, piano]
  assert.equal(partInWords(parts, 0), 'piano 1')
  assert.equal(partInWords(parts, 1), 'recorder')
  assert.equal(partInWords(parts, 2), 'piano 2')
})

describe('comparing a score with its page', () => {
  // Ode to Joy with pages to compare it with, viewed.
  const read = (): Editor => ({ ...openScore(odeToJoy()), comparing: 'off' })
  const press = (editor: Editor, key: string): Editor => {
    const command = commandOn(key, whereOf(editor))
    assert.ok(command?.edit, `${key} runs nothing`)
    return command.edit(editor, '')
  }
  const at = ({ selection }: Editor) => selection?.head.measure
  const ticked = ({ score }: Editor): number[] =>
    score.measures.flatMap((_, measure) =>
      isCompared(score, measure) ? [measure] : [],
    )

  test('one key ticks the measure and goes to the next that is not ticked, round to those passed over', () => {
    let editor = press(read(), '=')
    assert.equal(at(editor), 0)
    editor = press(press(editor, '='), 'L')
    assert.deepEqual([ticked(editor), at(editor)], [[0], 2])
    for (let measure = 2; measure < 16; measure += 1)
      editor = press(editor, '=')
    assert.equal(at(editor), 1)
    assert.equal(comparedInWords(editor.score), '15 of 16 compared')
  })

  test('once every measure is ticked it is a true copy, one press more takes nothing back, and a tick taken off ends it', () => {
    let editor = press(read(), '=')
    for (let measure = 0; measure < 17; measure += 1)
      editor = press(editor, '=')
    assert.equal(comparedInWords(editor.score), 'True copy')
    assert.equal(editor.notice, 'Every measure is compared.')
    editor = press(press(editor, 'H'), 'Backspace')
    assert.deepEqual([ticked(editor).includes(14), at(editor)], [false, 14])
    assert.equal(comparedInWords(editor.score), '15 of 16 compared')
    assert.equal(press(editor, 'Backspace').notice, 'There is no tick here.')
  })

  test('it goes on at the first measure not ticked from the one that is selected', () => {
    const compared = {
      ...read(),
      score: setCompared(odeToJoy(), [0, 1, 4, 5], true),
    }
    assert.equal(at(startComparing(compared)), 2)
    assert.equal(at(startComparing(goToMeasure(compared, 4))), 6)
  })

  test('several measures are ticked at once, and lose their ticks at once', () => {
    let editor = press(read(), '=')
    for (const key of ['Shift+ArrowRight', 'Shift+ArrowRight', '=']) {
      editor = press(editor, key)
    }
    assert.deepEqual([ticked(editor), at(editor)], [[0, 1, 2], 3])
    const back = goToMeasure(goToMeasure(editor, 1), 2, true)
    assert.deepEqual(ticked(press(back, 'Backspace')), [0])
  })

  test('a note mended in the measure being compared leaves its tick, and is ticked as it now is from any mode', () => {
    let editor = press(press(press(read(), '='), '='), 'H')
    editor = toggleNotes(setEditing(editor, true))
    // The last note leaves the cursor in the next measure.
    editor = type(editor, 'E', 'F', 'G', 'A')
    assert.equal(editor.cursor.measure, 1)
    assert.deepEqual(ticked(editor), [0])
    const next = press(editor, '=')
    assert.deepEqual([ticked(next), at(next)], [[0], 1])
    assert.equal(next.mode.name, 'view')
  })

  test('a measure edited while another is compared, or none is, loses its tick', () => {
    const compared = { ...read(), score: setCompared(odeToJoy(), [2, 3], true) }
    const edited = pitchSteps(setEditing(goToMeasure(compared, 3), true), 1)
    assert.deepEqual(ticked(edited), [2])
  })

  // Sixteen measures of which the third has nothing but rests, every one
  // ticked, with one or more of them being compared and the score edited.
  const allTicked = (from: number, to: number): Editor => {
    const whole = odeToJoy()
    const places = [0, 1].map((staff) => ({ part: 0, staff, measure: 2 }))
    const music = places.flatMap((place) =>
      staffMeasureAt(whole, place).voices.flatMap(({ events }, voice) =>
        events.map((_, event) => ({ ...place, voice, event })),
      ),
    )
    const score = deleteEvents(whole, music)
    const every = score.measures.map((_, measure) => measure)
    const open: Editor = {
      ...openScore(setCompared(score, every, true)),
      comparing: 'off',
    }
    const compared = compareSpan(startComparing(open), from, to)
    return setEditing(compared, true)
  }

  for (const [selected, editor] of [
    ['one measure', allTicked(4, 4)],
    ['some measures', allTicked(4, 6)],
    ['every measure', allTicked(0, 15)],
  ] as const) {
    for (const semitones of [2, 12]) {
      test(`transposing by ${semitones} with ${selected} compared drops every tick, and undo brings each back`, () => {
        const transposed = transpose(editor, semitones)
        assert.deepEqual(ticked(transposed), [])
        const undone = undo(transposed)
        assert.equal(comparedInWords(undone.score), 'True copy')
        assert.deepEqual(ticked(redo(undone)), [])
      })
    }
  }

  test('a key set for the whole score drops the tick of the measure being compared with the others', () => {
    const inD = typedLine(allTicked(0, 0), 'key D')
    assert.equal(inD.score.measures[15]?.key.fifths, 2)
    assert.deepEqual(ticked(inD), [])
  })

  test('undo takes back what was mended with its tick, and no other tick', () => {
    let editor = setEditing(press(press(read(), '='), 'L'), true)
    editor = press(pitchSteps(editor, 1), '=')
    editor = press(editor, '=')
    assert.deepEqual(ticked(editor), [1, 2])
    const undone = undo(setEditing(editor, true))
    assert.deepEqual(ticked(undone), [2])
    assert.deepEqual(ticked(redo(undone)), [1, 2])
  })

  test('a tick settles no issue, and an issue passed in the measure ticks nothing and stays there', () => {
    const place = { part: 0, staff: 0, measure: 2 }
    const doubted = markUnsure(odeToJoy(), [place], 'page')
    const comparing = goToMeasure(
      startComparing({ ...read(), score: doubted }),
      2,
    )
    const issue = currentIssue(comparing)
    assert.ok(issue)
    const passed = passIssue(setEditing(comparing, true))
    assert.deepEqual([ticked(passed), at(passed)], [[], 2])
    assert.equal(issuesOf(passed.score).length, 0)
    assert.equal(passIssue(passed).notice, 'No issue in this measure.')
    assert.equal(issuesOf(press(comparing, '=').score).length, 1)
  })

  test('Escape ends it from viewing, and so does reading', () => {
    const editor = press(read(), '=')
    assert.equal(press(editor, 'Escape').comparing, 'off')
    assert.equal(setReading(editor, true).comparing, 'off')
  })

  test('a score with no page to compare with, or where it is not offered, has no sign of it', () => {
    const editor = openScore(odeToJoy())
    const where = whereOf(editor)
    assert.equal(commandOn('=', where), undefined)
    assert.deepEqual(choicesFound('compare', editor, where), [])
    assert.equal(readLine('compare', editor).run, undefined)
    assert.equal(readLine('compare', read()).says, 'Compare with the page')
  })
})
