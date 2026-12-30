// Which of a measure's marks are written on the row over the tempo marks,
// and in what words.

import { JUMP_WORDS, readTempoWords, type MeasureMeta } from '@gakufu/core'

// A measure's tempo words where they change the speed for a while, or end such
// a change. Any others are the name of a tempo, and are drawn with its number.
export function changeWords(meta: MeasureMeta): string | undefined {
  const words = meta.tempoWords
  const kind = words && readTempoWords(words)?.kind
  return kind === 'change' || kind === 'aTempo' ? words : undefined
}

// The words before a measure's last barline, in the order they are
// followed.
export function endWords(meta: MeasureMeta): string {
  return [
    meta.toCoda ? 'To Coda' : undefined,
    meta.fine ? 'Fine' : undefined,
    meta.jump ? JUMP_WORDS[meta.jump] : undefined,
  ]
    .filter((words) => words !== undefined)
    .join('  ')
}

export function hasSigns(meta: MeasureMeta): boolean {
  return (
    meta.rehearsal !== undefined ||
    meta.segno === true ||
    meta.coda === true ||
    endWords(meta) !== '' ||
    changeWords(meta) !== undefined
  )
}
