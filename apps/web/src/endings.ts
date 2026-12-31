// Repeat signs and first and second endings, put on the selected measures
// so that what stands is always something print has: a first ending after
// music that it goes back over, the end repeat sign at its end, and a second
// ending right after it. What would break that is refused, with why.

import { setMeasureMeta, type MeasureMeta, type Score } from '@gakufu/core'
import { apply, refuse, selectedSpan, type Editor } from './editor.ts'
import type { Told } from './pointer.ts'

const NOTHING_BEFORE = 'A first ending needs music before it to repeat.'
const NOTHING_AFTER = 'Add a measure after it for the second ending.'
const STARTS_INSIDE = 'A repeat starts inside these measures.'
const ENDS_INSIDE = 'A repeat ends inside these measures.'
const NEXT_IS_ENDING = 'The next ending would have nothing to repeat.'
const NO_FIRST: Told = {
  keys: 'A second ending follows a first. Press 1 on the first.',
  touch: 'A second ending follows a first. Put “First ending” first.',
}
const FIRST_NEEDS_SECOND: Told = {
  keys: 'A first ending needs its second. 1 on the first removes both.',
  touch: 'A first ending needs its second. It takes both off.',
}
const ALL_OF_FIRST: Told = {
  keys: 'This is all of the first ending. 1 removes it.',
  touch: 'This is all of the first ending. “First ending” removes it.',
}
const OTHER_ENDINGS: Told = {
  keys: '1 and 2 change only a plain first or second ending.',
  touch: 'Only a plain first or second ending can be changed.',
}

type Pass = 1 | 2

function isUnder(measures: MeasureMeta[], at: number, pass: Pass): boolean {
  return measures[at]?.ending?.join() === String(pass)
}

// The first and the last of the measures around one, itself included, that
// follow one another under an ending.
function runFrom(measures: MeasureMeta[], at: number, pass: Pass): number {
  let first = at
  while (isUnder(measures, first - 1, pass)) first -= 1
  return first
}

function runTo(measures: MeasureMeta[], at: number, pass: Pass): number {
  let last = at
  while (isUnder(measures, last + 1, pass)) last += 1
  return last
}

function isEvery(
  measures: MeasureMeta[],
  { first, last }: { first: number; last: number },
  is: (meta: MeasureMeta) => boolean,
): boolean {
  return measures.slice(first, last + 1).every(is)
}

// Whether the selected measures, or an ending they touch, have a third
// ending, or one for several passes, as an opened file can.
function hasOtherEndings(
  measures: MeasureMeta[],
  { first, last }: { first: number; last: number },
): boolean {
  let from = first
  while (measures[from - 1]?.ending) from -= 1
  let to = last
  while (measures[to + 1]?.ending) to += 1
  return !isEvery(
    measures,
    { first: from, last: to },
    ({ ending }) => !ending || ['1', '2'].includes(ending.join()),
  )
}

// Whether the measure before is one a first ending here goes back over.
function hasMusicBefore(measures: MeasureMeta[], at: number): boolean {
  const before = measures[at - 1]
  return (
    before !== undefined &&
    !measures[at]?.repeatStart &&
    !before.ending &&
    !before.repeatEnd
  )
}

function setEndings(
  score: Score,
  from: number,
  to: number,
  pass: Pass | undefined,
): Score {
  let changed = score
  for (let measure = from; measure <= to; measure += 1) {
    changed = setMeasureMeta(changed, measure, { ending: pass && [pass] })
  }
  return changed
}

function setEndSigns(
  score: Score,
  from: number,
  to: number,
  repeatEnd: boolean,
): Score {
  let changed = score
  for (let measure = from; measure <= to; measure += 1) {
    changed = setMeasureMeta(changed, measure, { repeatEnd })
  }
  return changed
}

// Takes off a first ending, given a measure of it, with the second after
// it. Its end repeat sign goes too, unless a sign before it starts the
// repeat, which was then there without the endings.
function withoutEndings(score: Score, at: number): Score {
  const { measures } = score
  const first = runFrom(measures, at, 1)
  const last = runTo(measures, at, 1)
  const before = measures.slice(0, first)
  const isStarted =
    before.findLastIndex((meta) => meta.repeatStart) >
    before.findLastIndex((meta) => meta.repeatEnd)
  const bare = setEndings(score, first, runTo(measures, last, 2), undefined)
  return setMeasureMeta(bare, last, { repeatEnd: isStarted })
}

// Whether the selected measures are all in an ending of this pass alone.
export function isUnderEnding(editor: Editor, pass: Pass): boolean {
  return isEvery(
    editor.score.measures,
    selectedSpan(editor),
    ({ ending }) => ending?.join() === String(pass),
  )
}

// Makes the selected measures a first ending, joined to one they are next
// to: the repeat sign after them and a second ending on the measure that
// follows come with it. In a repeat that is there already, its end sign
// moves to the end of the first ending. Pressed on measures that are all in
// a first ending, it takes that ending off with its second.
export function firstEnding(editor: Editor): Editor {
  const selection = selectedSpan(editor)
  const { measures } = editor.score
  if (hasOtherEndings(measures, selection)) return refuse(editor, OTHER_ENDINGS)
  const { first, last } = selection
  if (isUnderEnding(editor, 1)) {
    return apply(editor, (score) => withoutEndings(score, first))
  }
  const from = measures[first]?.repeatStart
    ? first
    : runFrom(measures, first, 1)
  const to = measures[last + 1]?.repeatStart ? last : runTo(measures, last, 1)
  if (measures.slice(from + 1, to + 1).some((meta) => meta.repeatStart)) {
    return refuse(editor, STARTS_INSIDE)
  }
  if (!hasMusicBefore(measures, from)) return refuse(editor, NOTHING_BEFORE)
  if (to + 1 >= measures.length) return refuse(editor, NOTHING_AFTER)
  const second = runTo(measures, to + 1, 2)
  if (isUnder(measures, second, 1) || isUnder(measures, second + 1, 1)) {
    return refuse(editor, NEXT_IS_ENDING)
  }
  return apply(editor, (score) => {
    const oldSign = signOfRepeat(measures, from)
    const unsigned = setEndSigns(score, from, Math.max(to, oldSign), false)
    const first = setEndings(unsigned, from, to, 1)
    const signed = setMeasureMeta(first, to, { repeatEnd: true })
    return setEndings(signed, to + 1, second, 2)
  })
}

// The measure with the end sign of the repeat a measure is in, when the
// repeat has one that is not another first ending's: -1 when it has none.
function signOfRepeat(measures: MeasureMeta[], at: number): number {
  const sign = measures.findIndex(
    (meta, index) => index >= at && meta.repeatEnd,
  )
  const start = measures.findIndex(
    (meta, index) => index > at && meta.repeatStart,
  )
  const isAnothers = start !== -1 && start <= sign
  return isAnothers || (measures[sign]?.ending && sign > at) ? -1 : sign
}

// Makes the second ending go on to the end of the selected measures, or
// start at them, where the first then ends. Pressed on the last measures
// of a second ending, it ends the ending before them.
export function secondEnding(editor: Editor): Editor {
  const selection = selectedSpan(editor)
  const { measures } = editor.score
  if (hasOtherEndings(measures, selection)) return refuse(editor, OTHER_ENDINGS)
  const { first, last } = selection
  if (isUnderEnding(editor, 2)) {
    const from = runFrom(measures, first, 2)
    const isPart = isUnder(measures, from - 1, 1)
    if (isPart && from === first) return refuse(editor, FIRST_NEEDS_SECOND)
    return apply(editor, (score) =>
      setEndings(
        score,
        isPart ? first : from,
        runTo(measures, last, 2),
        undefined,
      ),
    )
  }
  const from = runFrom(measures, first, 2)
  if (!isUnder(measures, from - 1, 1)) {
    return refuse(editor, isUnder(measures, from, 1) ? ALL_OF_FIRST : NO_FIRST)
  }
  const firstEnd = runTo(measures, from - 1, 1)
  const to = runTo(measures, Math.max(last, firstEnd), 2)
  if (isUnder(measures, to + 1, 1)) return refuse(editor, NEXT_IS_ENDING)
  if (measures.slice(firstEnd + 1, to + 1).some((meta) => meta.repeatEnd)) {
    return refuse(editor, ENDS_INSIDE)
  }
  return apply(editor, (score) => {
    const unsigned = setMeasureMeta(score, firstEnd, { repeatEnd: false })
    const second = setEndings(unsigned, from, to, 2)
    return setMeasureMeta(second, from - 1, { repeatEnd: true })
  })
}

// Where the end sign of a repeat of these measures stands: at the end of
// its first ending when they end in one, or in the second after it, and
// otherwise at the last of them. Where they end in a later ending, it is the
// sign that ending goes back from.
function endSignPlace(
  measures: MeasureMeta[],
  { first, last }: { first: number; last: number },
): number {
  if (hasOtherEndings(measures, { first: last, last })) {
    const sign = measures.findLastIndex(
      (meta, index) => index <= last && meta.repeatEnd,
    )
    return sign >= first ? sign : last
  }
  const beforeSecond = isUnder(measures, last, 2)
    ? runFrom(measures, last, 2) - 1
    : last
  return beforeSecond >= first && isUnder(measures, beforeSecond, 1)
    ? runTo(measures, beforeSecond, 1)
    : last
}

// Takes off every sign and ending of the repeat from one measure to the
// other, and the endings that follow it. An ending it starts in stays, as it
// is the last of the repeat before.
function withoutRepeat(score: Score, first: number, end: number): Score {
  const { measures } = score
  const { ending } = measures[first] ?? {}
  let own = first
  if (measures[first - 1]?.repeatEnd && ending) {
    while (measures[own]?.ending?.join() === ending.join()) own += 1
  }
  let last = end
  while (measures[last + 1]?.ending && !measures[last + 1]?.repeatStart) {
    last += 1
  }
  const unsigned = setMeasureMeta(score, first, { repeatStart: false })
  return setEndings(
    setEndSigns(unsigned, first, last, false),
    own,
    last,
    undefined,
  )
}

// Whether repeat signs stand around the selected measures.
export function isRepeated(editor: Editor): boolean {
  const selection = selectedSpan(editor)
  const { measures } = editor.score
  const end = endSignPlace(measures, selection)
  return Boolean(
    measures[selection.first]?.repeatStart && measures[end]?.repeatEnd,
  )
}

// Puts repeat signs around the selected measures, or takes them off when
// both are there, and with them the endings, which are nothing without a
// repeat.
export function repeatMeasures(editor: Editor): Editor {
  const selection = selectedSpan(editor)
  const { first } = selection
  const { measures } = editor.score
  const end = endSignPlace(measures, selection)
  const has = isRepeated(editor)
  if (!has && isUnder(measures, first, 1)) {
    return refuse(editor, 'A repeat starts before its endings, not in them.')
  }
  if (!has && isUnder(measures, end + 1, 1)) {
    return refuse(editor, NEXT_IS_ENDING)
  }
  return apply(editor, (score) =>
    has
      ? withoutRepeat(score, first, end)
      : setMeasureMeta(
          setMeasureMeta(score, first, { repeatStart: true }),
          end,
          { repeatEnd: true },
        ),
  )
}
