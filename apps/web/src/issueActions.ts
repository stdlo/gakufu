// Going through the issues of a score: which one is looked at, going from one
// to the next, and what can be done about each.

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
import { isUnsureKind, issuesOf, type Issue, type IssueKind } from './issues.ts'

export const NO_ISSUES = 'No issues.'

// What is said after which issue is gone to. A finger has the list's button.
const PASSES: Told = { keys: ' Enter: fine as written.', touch: '' }

// While measures are compared with their page, the issues looked at are theirs,
// though the cursor in Notes has gone on.
function measureOf(editor: Editor): number | undefined {
  const { mode, cursor, selection, comparing } = editor
  return mode.name === 'notes' && comparing !== 'on'
    ? cursor.measure
    : selection?.head.measure
}

// The issue being looked at: the one last gone to while the selection is
// still in its measures, or else the first one where the selection is.
export function currentIssue(editor: Editor): Issue | undefined {
  const measure = measureOf(editor)
  const list = issuesOf(editor.score)
  if (measure === undefined || list.length === 0) return undefined
  const here = list.filter(
    ({ first, last }) => first <= measure && measure <= last,
  )
  return here.find(({ key }) => key === editor.issue) ?? here[0]
}

// How many issues are left, as the status line says it after one is gone.
function leftWords(score: Score): string {
  const { length } = issuesOf(score)
  if (length === 0) return NO_ISSUES
  return length === 1 ? '1 issue left.' : `${length} issues left.`
}

// The editor with the first note of a staff's measure selected, or, while
// selecting is held on, with the selection taken on to that measure.
function goneTo(editor: Editor, at: MeasureRef): Editor {
  return holdsSelecting(editor)
    ? goToMeasure(editor, at.measure)
    : select(editor, { ...at, voice: 0, event: 0 })
}

// Goes to the first note of an issue, and says which of them it is.
export function goToIssue(editor: Editor, issue: Issue): Editor {
  const [at] = issue.at
  const there = at ? goneTo(editor, at) : editor
  const list = issuesOf(editor.score)
  const place = list.findIndex(({ key }) => key === issue.key) + 1
  const passes = editor.mode.name === 'view' ? '' : inWords(PASSES)
  const notice = `Issue ${place} of ${list.length}.${passes}`
  return { ...there, issue: issue.key, notice }
}

// Goes to the next issue or the one before, round from the end to the start.
export function stepIssue(editor: Editor, direction: 1 | -1): Editor {
  const list = issuesOf(editor.score)
  const current = currentIssue(editor)
  const measure = measureOf(editor) ?? -1
  const next = current
    ? list[(list.indexOf(current) + direction + list.length) % list.length]
    : direction === 1
      ? (list.find(({ first }) => first > measure) ?? list[0])
      : (list.findLast(({ last }) => last < measure) ?? list.at(-1))
  return next ? goToIssue(editor, next) : refuse(editor, NO_ISSUES)
}

// Passes the issue being looked at as fine as it is written, which takes it off
// the list, and goes to the next. With no issue where the selection is, it only
// goes to the next. While the score is compared with its page it stays at the
// measure that is.
export function passIssue(editor: Editor): Editor {
  const issue = currentIssue(editor)
  const isComparing = editor.comparing === 'on'
  if (!issue) {
    return isComparing
      ? refuse(editor, 'No issue in this measure.')
      : stepIssue(editor, 1)
  }
  const passed = isUnsureKind(issue.kind)
    ? clearUnsure(editor.score, issue.at)
    : passAsRight(editor.score, issue.passes)
  const done = commit(editor, passed, {})
  if (done.score === editor.score) return done
  const left = issuesOf(done.score)
  const next = left.find(({ first }) => first >= issue.first) ?? left[0]
  const there = next && !isComparing ? goToIssue(done, next) : done
  return { ...there, notice: leftWords(done.score) }
}

// Takes in a change that puts right an issue, and says how many are left, after
// what else there is to say of it.
function fixed(editor: Editor, changed: Score, says = ''): Editor {
  const done = commit(editor, changed, {})
  if (done.score === editor.score || done.notice) return done
  return { ...done, notice: says + leftWords(done.score) }
}

function eventsOf(score: Score, issue: Issue): EventRef[] {
  return issue.at.flatMap((at) =>
    staffMeasureAt(score, at).voices.flatMap((voice, voiceIndex) =>
      voice.events.map((_, event) => ({ ...at, voice: voiceIndex, event })),
    ),
  )
}

// The score with the measures of an issue an octave up or down.
function octaveMoved(score: Score, issue: Issue, by: 1 | -1): Score {
  const interval = { steps: 7 * by, semitones: 12 * by }
  return transposeEvents(score, eventsOf(score, issue), interval)
}

export type Fix = { label: string; does: (editor: Editor) => Editor }

// The measure a time for an issue is set from: its first, or the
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

// Plays the groups of an issue as groups, in its measures and in every
// other of the score that the same makes right.
function groupsFix(score: Score, groups: UnsaidGroups): Fix {
  const alike = issuesOf(score).filter((issue) => issue.groups === groups)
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

// What can be done about an issue, each as a button: the changes that put it
// right, then leaving it as it is.
export function fixesFor(issue: Issue, score: Score): Fix[] {
  const { kind, first, last, time, groups, misread } = issue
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
      does: (editor) => fixed(editor, fillWithRests(editor.score, issue.at)),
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
    isInRange(octaveMoved(score, issue, by), issue.at)
  if (isMoved) {
    fixes.push({
      label: kind === 'low' ? 'An octave higher' : 'An octave lower',
      does: (editor) => fixed(editor, octaveMoved(editor.score, issue, by)),
    })
  }
  const label = kind === 'guess' ? 'Keep it' : 'Fine as written'
  return [...fixes, { label, does: passIssue }]
}

// The word a mark on the page carries, so that no two kinds look alike.
export const TAGS: Record<IssueKind, string> = {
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
export function tagClass(kind: IssueKind): string {
  return isUnsureKind(kind) ? 'issue-tag doubted' : 'issue-tag'
}
