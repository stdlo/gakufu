// What a section that is only named is played with.

import type { Section, Song } from './song.ts'

// A section's name in small letters, without the parentheses, the "repeat", and
// the number that one played again may be written with.
export function kindOfSection(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[()]/g, '')
    .replace(/^\s*(?:repeat|rep\.?)\s+/, '')
    .replace(/[\s\d.:]+$/, '')
    .trim()
}

function numberOf(name: string): string | undefined {
  return /\d+/.exec(name)?.[0]
}

// Whether two names are of one section. Verses with other numbers have other
// words, and choruses have not.
function areOfOneSection(one: string, other: string): boolean {
  const kind = kindOfSection(one)
  const isOtherVerse = kind === 'verse' && numberOf(one) !== numberOf(other)
  return kind !== '' && kind === kindOfSection(other) && !isOtherVerse
}

// The section whose lines are played at one: itself, or where it is only named,
// the last before it with that name, or else with one that means the same, as
// "[CHORUS]", "[Chorus 2]", and "[Repeat chorus]" mean "[Chorus]". One that is
// named for the first time is itself, with nothing to play.
export function sectionPlayed({ sections }: Song, at: number): Section {
  const section = sections[at]
  if (!section) throw new RangeError('No section at this place of the song')
  const { name, lines } = section
  if (name === undefined || lines.length > 0) return section
  const written = sections.slice(0, at).filter((one) => one.lines.length > 0)
  return (
    written.findLast((one) => one.name === name) ??
    written.findLast((one) => areOfOneSection(name, one.name ?? '')) ??
    section
  )
}
