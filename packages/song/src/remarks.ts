// What a sheet says that nobody sings, apart from the song: how to play it,
// which is read before it begins, and who typed it and what they had to say,
// which is not. It is told by the words, and what stands under the name of a
// section is said of that and stays there.

import type { Line, Song } from './song.ts'

// Who typed a sheet, or where it is from.
const OF_SHEET =
  /^\W*(?:(?:tabbed|transcribed|arranged|submitted|typed|written out) by|(?:tabs?|chords|transcription) by)\b|https?:|\bwww\.|\S@\S+\.\w/i

export function isOfSheet(text: string): boolean {
  return OF_SHEET.test(text)
}

// What only somebody who tells how to play says.
const HOW_TO_PLAY = new RegExp(
  [
    String.raw`\b(?:strum\w*|picking|pick (?:the|each|with)|finger\w*|frets?|capo)\b`,
    String.raw`\b(?:tun(?:ed|ing)|tune (?:to|up|down|the|your)|barr?e|strings?|thumb)\b`,
    String.raw`\b(?:mut(?:e|es|ed|ing)|palm|ring|hammer\w*|pull(?:ed|ing)?[ -]?offs?)\b`,
    String.raw`\b(?:slid(?:e|es|ing)|bend\w*|vibrato|harmonics?|arpeggi\w*)\b`,
    String.raw`\b(?:tempo|bpm|beats?|rhythm|swing|swung|shuffle|triplets?|measures?)\b`,
    String.raw`\b(?:chord|key|octaves?|(?:down|up)strokes?|slow(?:ly|er)|softly|loud(?:ly|er))\b`,
    String.raw`\b(?:optional|brackets|parenthes[ei]s)\b`,
    String.raw`^\W*(?:play|hold|repeat|use|keep)\b`,
  ].join('|'),
  'i',
)
// The way of the hand in letters, as "D DU UDU".
const STROKES = /\b[DU](?:[ -]*[DUX]){2,}\b/

function saysHowToPlay(text: string): boolean {
  return HOW_TO_PLAY.test(text) || STROKES.test(text)
}

// What is said of the sheet itself after the song.
const TO_READERS =
  /\b(?:tabs?|chords|corrections?|comments?|version|by ear|rat(?:e|ings?)|feedback)\b|^\W*enjoy\W*$/i

type Said = Extract<Line, { kind: 'remark' | 'words' }>

// A line that may be said and not sung: it has nothing over it.
function isSaid(line: Line): line is Said {
  return (
    line.kind === 'remark' ||
    (line.kind === 'words' && line.chords.length === 0 && !line.over)
  )
}

function isMusic(line: Line): boolean {
  return line.kind !== 'blank' && !isSaid(line)
}

// Lines that say one thing: one that starts with a small letter goes on from
// the line before it.
function thingsSaid(lines: Line[]): Said[][] {
  const things: Said[][] = []
  let before: Line | undefined
  for (const line of lines) {
    if (isSaid(line)) {
      const goesOn =
        before !== undefined &&
        isSaid(before) &&
        !isOfSheet(before.text) &&
        !isOfSheet(line.text) &&
        /^\s*\p{Ll}/u.test(line.text)
      if (goesOn) things.at(-1)?.push(line)
      else things.push([line])
    }
    before = line
  }
  return things
}

export type RemarksAside = {
  // Each as it is typed, line by line.
  howToPlay: string[]
  ofSheet: string[]
  // The lines these are, and the blank ones between them, which are then not
  // among the lines of the song.
  lines: Set<Line>
}

// The remarks that stand apart from the song: those before it, those of the
// sheet after it, and a link or the name of who typed it anywhere.
export function remarksAside({
  sections,
}: Pick<Song, 'sections'>): RemarksAside {
  const howToPlay: string[] = []
  const ofSheet: string[] = []
  const lines = new Set<Line>()
  const setAside = (thing: Said[], to: string[]) => {
    to.push(...thing.map(({ text }) => text.trim()))
    for (const line of thing) lines.add(line)
  }

  const [first] = sections
  if (first && first.name === undefined) {
    const firstPlayed = first.lines.findIndex(isMusic)
    const before =
      firstPlayed === -1 ? first.lines : first.lines.slice(0, firstPlayed)
    // Words may be sung with no chord over them, but not before the first
    // section that has a name.
    const areSung = firstPlayed !== -1 || sections.length === 1
    for (const thing of thingsSaid(before)) {
      if (areSung && thing.some(({ kind }) => kind === 'words')) continue
      const text = thing.map((line) => line.text).join(' ')
      const isHow = !isOfSheet(text) && saysHowToPlay(text)
      setAside(thing, isHow ? howToPlay : ofSheet)
    }
    if (before.every((line) => line.kind === 'blank' || lines.has(line))) {
      for (const line of before) lines.add(line)
    }
  }

  const last = sections.at(-1)?.lines ?? []
  const after = last.slice(last.findLastIndex(isMusic) + 1)
  const blank = after.findIndex(({ kind }) => kind === 'blank')
  const isAfterMusic = new Set(after)
  const isAfterBlank = new Set(blank === -1 ? [] : after.slice(blank))
  for (const line of sections.flatMap((section) => section.lines)) {
    if (!isSaid(line) || lines.has(line)) continue
    const isLast =
      isAfterMusic.has(line) &&
      !saysHowToPlay(line.text) &&
      (line.kind === 'remark' ||
        (isAfterBlank.has(line) && TO_READERS.test(line.text)))
    if (isLast || isOfSheet(line.text)) setAside([line], ofSheet)
  }
  return { howToPlay, ofSheet, lines }
}
