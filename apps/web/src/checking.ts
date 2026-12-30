// Going through what is left to check in a score: which thing is being
// checked, going from one to the next, and what can be done about each.

import {
  clearUnsure,
  correctTime,
  fillWithRests,
  passAsRight,
  playUnsaidGroups,
  setPickup,
  setTime,
  shortenHold,
  staffMeasureAt,
  transposeEvents,
  type EventRef,
  type MeasureRef,
  type Score,
  type UnsaidGroups,
} from '@gakufu/core'
import { commit, holdsSelecting, refuse, type Editor } from './editor.ts'
import { isInRange } from './findings.ts'
import { inWords, type Told } from './pointer.ts'
import { goToMeasure, select } from './selection.ts'
import { isUnsureKind, toCheck, type Check, type CheckKind } from './toCheck.ts'

export const NOTHING_LEFT = 'Nothing left to check.'

// What is said after which thing is gone to. A finger has the list's button.
const PASSES: Told = { keys: ' Enter passes it.', touch: '' }

function measureOf({ mode, cursor, selection }: Editor): number | undefined {
  return mode.name === 'notes' ? cursor.measure : selection?.head.measure
}

// The thing being checked: the one last gone to while the selection is
// still in its measures, or else the first one where the selection is.
export function currentCheck(editor: Editor): Check | undefined {
  const measure = measureOf(editor)
  const list = toCheck(editor.score)
  if (measure === undefined || list.length === 0) return undefined
  const here = list.filter(
    ({ first, last }) => first <= measure && measure <= last,
  )
  return here.find(({ key }) => key === editor.checking) ?? here[0]
}

// How many things are left, as the status line says it after one is gone.
function leftWords(score: Score): string {
  const { length } = toCheck(score)
  return length === 0 ? NOTHING_LEFT : `${length} left to check.`
}

// The editor with the first note of a staff's measure selected, or, while
// selecting is held on, with the selection taken on to that measure.
function goneTo(editor: Editor, at: MeasureRef): Editor {
  return holdsSelecting(editor)
    ? goToMeasure(editor, at.measure)
    : select(editor, { ...at, voice: 0, event: 0 })
}

// Goes to the first note of a thing to check, and says which of them it is.
export function goToCheck(editor: Editor, check: Check): Editor {
  const [at] = check.at
  const there = at ? goneTo(editor, at) : editor
  const list = toCheck(editor.score)
  const place = list.findIndex(({ key }) => key === check.key) + 1
  const passes = editor.mode.name === 'view' ? '' : inWords(PASSES)
  const notice = `${place} of ${list.length} to check.${passes}`
  return { ...there, checking: check.key, notice }
}

// Goes to the next thing to check or the one before, round from the end to
// the start.
export function stepCheck(editor: Editor, direction: 1 | -1): Editor {
  const list = toCheck(editor.score)
  const current = currentCheck(editor)
  const measure = measureOf(editor) ?? -1
  const next = current
    ? list[(list.indexOf(current) + direction + list.length) % list.length]
    : direction === 1
      ? (list.find(({ first }) => first > measure) ?? list[0])
      : (list.findLast(({ last }) => last < measure) ?? list.at(-1))
  return next ? goToCheck(editor, next) : refuse(editor, NOTHING_LEFT)
}

// Passes the thing being checked as right as it is, which takes it off the
// list, and goes to the next. With nothing to check where the selection is,
// it only goes to the next.
export function passCheck(editor: Editor): Editor {
  const check = currentCheck(editor)
  if (!check) return stepCheck(editor, 1)
  const passed = isUnsureKind(check.kind)
    ? clearUnsure(editor.score, check.at)
    : passAsRight(editor.score, check.passes)
  const done = commit(editor, passed, {})
  if (done.score === editor.score) return done
  const left = toCheck(done.score)
  const next = left.find(({ first }) => first >= check.first) ?? left[0]
  const there = next ? goToCheck(done, next) : done
  return { ...there, notice: `Passed as right. ${leftWords(done.score)}` }
}

// Takes in a change that puts right the thing being checked, and says how
// many are left, after what else there is to say of it.
function fixed(editor: Editor, changed: Score, says = ''): Editor {
  const done = commit(editor, changed, {})
  if (done.score === editor.score || done.notice) return done
  return { ...done, notice: says + leftWords(done.score) }
}

function eventsOf(score: Score, check: Check): EventRef[] {
  return check.at.flatMap((at) =>
    staffMeasureAt(score, at).voices.flatMap((voice, voiceIndex) =>
      voice.events.map((_, event) => ({ ...at, voice: voiceIndex, event })),
    ),
  )
}

// The score with the measures of a thing to check an octave up or down.
function octaveMoved(score: Score, check: Check, by: 1 | -1): Score {
  const interval = { steps: 7 * by, semitones: 12 * by }
  return transposeEvents(score, eventsOf(score, check), interval)
}

export type Fix = { label: string; does: (editor: Editor) => Editor }

// The measure a time for a thing to check is set from: its first, or the
// pickup that leads into it, which is counted in the time of what follows.
function timeFrom(score: Score, first: number): number {
  return score.measures[first - 1]?.pickup ? first - 1 : first
}

// What the button says that plays groups with no figure over them as groups.
const TO_A_BEAT: Record<UnsaidGroups, string> = {
  six: 'Six to a beat',
  three: 'Three to a beat',
  both: '3 and 6 a beat',
}

// Plays the groups of a thing to check as groups, in its measures and in every
// other of the score that the same makes right.
function groupsFix(score: Score, groups: UnsaidGroups): Fix {
  const alike = toCheck(score).filter((check) => check.groups === groups)
  const measures = [
    ...new Set(alike.flatMap(({ at }) => at.map(({ measure }) => measure))),
  ]
  const name = TO_A_BEAT[groups]
  // Most of the measures may be out of sight, so how many there are is said
  // before the press and after it.
  const count = measures.length > 1 ? `${measures.length} measures` : undefined
  return {
    label: count ? `${name}, ${count}` : name,
    does: (editor) =>
      fixed(
        editor,
        playUnsaidGroups(editor.score, measures),
        count && `${count} changed. `,
      ),
  }
}

// What the button says that passes a thing as right.
function rightLabel(kind: CheckKind): string {
  if (kind === 'guess') return 'Keep it'
  if (kind === 'jump') return 'Leave as written'
  return isUnsureKind(kind) ? 'It is right' : 'Right as written'
}

// What can be done about a thing to check, each as a button: the changes
// that put it right, then passing it as right.
export function fixesFor(check: Check, score: Score): Fix[] {
  const { kind, first, last, time, groups, misread } = check
  const one = first === last
  const fixes: Fix[] = []
  if (misread) {
    fixes.push({
      label: `Make it ${misread.time.beats}/${misread.time.beatType}`,
      does: (editor) => fixed(editor, correctTime(editor.score, misread)),
    })
  }
  if (groups) fixes.push(groupsFix(score, groups))
  if (time) {
    fixes.push({
      label: `Set ${time.beats}/${time.beatType} from here`,
      does: (editor) =>
        fixed(
          editor,
          setTime(editor.score, timeFrom(editor.score, first), time),
        ),
    })
  }
  if (kind === 'short') {
    fixes.push({
      label: 'Fill with rests',
      does: (editor) => fixed(editor, fillWithRests(editor.score, check.at)),
    })
  }
  if (kind === 'short' && one) {
    fixes.push({
      label: 'Make a pickup',
      does: (editor) => fixed(editor, setPickup(editor.score, first, true)),
    })
  }
  if (kind === 'guess') {
    fixes.push({
      label: 'Remove it',
      does: (editor) => fixed(editor, shortenHold(editor.score, first)),
    })
  }
  // An octave is offered only where it brings every note into range.
  const by = kind === 'low' ? 1 : -1
  const isMoved =
    (kind === 'low' || kind === 'high') &&
    isInRange(octaveMoved(score, check, by), check.at)
  if (isMoved) {
    fixes.push({
      label: kind === 'low' ? 'Up an octave' : 'Down an octave',
      does: (editor) => fixed(editor, octaveMoved(editor.score, check, by)),
    })
  }
  return [...fixes, { label: rightLabel(kind), does: passCheck }]
}

// The word a mark on the page carries, so that no two kinds look alike.
export const TAGS: Record<CheckKind, string> = {
  short: 'short',
  long: 'long',
  time: 'time',
  page: 'unsure',
  take: 'unsure',
  unsure: 'unsure',
  guess: 'guess',
  low: 'low',
  high: 'high',
  unplayable: 'range',
  jump: 'jump',
}

// How a tag looks: one way for what is wrong, another for what is unsure.
export function tagClass(kind: CheckKind): string {
  return isUnsureKind(kind) ? 'check-tag doubted' : 'check-tag'
}
