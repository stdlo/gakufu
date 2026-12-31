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

// What sections that are the same one have alike in their names, or nothing for
// a name that says none. Verses with other numbers have other words, and
// choruses have not.
function sameSection(name: string): string | undefined {
  const kind = kindOfSection(name)
  return kind === 'verse' ? `verse ${numberOf(name)}` : kind || undefined
}

// The section whose lines are played at each: itself, or where it is only named,
// the last before it with that name, or else with one that means the same, as
// "[CHORUS]", "[Chorus 2]", and "[Repeat chorus]" mean "[Chorus]". One that is
// named for the first time is itself, with nothing to play.
export function sectionsPlayed({
  sections,
}: Pick<Song, 'sections'>): Section[] {
  const byName = new Map<string, Section>()
  const byMeaning = new Map<string, Section>()
  return sections.map((section) => {
    const { name, lines } = section
    if (name === undefined) return section
    const meaning = sameSection(name)
    if (lines.length > 0) {
      byName.set(name, section)
      if (meaning) byMeaning.set(meaning, section)
      return section
    }
    return byName.get(name) ?? byMeaning.get(meaning ?? '') ?? section
  })
}
