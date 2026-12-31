// The scores that are made of a song and the song that is made of a score. Each
// is stored beside what it was made of, which stays as it is.

import { textThatFits, type ImportReport, type Score } from '@gakufu/core'
import { sectionsPlayed, type Song, type Told } from '@gakufu/song'
import {
  leadSheetFromSong,
  scoreFromRiff,
  songFromScore,
} from '@gakufu/song/score'
import { newId, saveScore } from '../db.ts'
import { saveSong } from './changeSongs.ts'

// A score that was stored, and what of the song it has in another way or not at
// all.
type Made = { id: string; report: ImportReport }

async function stored(made: {
  score: Score
  report: ImportReport
}): Promise<Made> {
  const { score, report } = made
  const { composer } = score
  try {
    await saveScore({
      ...score,
      title: textThatFits('title', score.title),
      ...(composer && { composer: textThatFits('composer', composer) }),
    })
  } catch (error) {
    throw new Error('The browser refused to store the score.', { cause: error })
  }
  return { id: score.id, report }
}

// The words and the chord names of a song in measures, with an empty melody.
export async function makeSheetMusic(song: Song): Promise<Made> {
  return stored(leadSheetFromSong(song, newId()))
}

// A riff of a song, by where it stands and what it is called: after its section,
// with a number where that has several.
export type RiffPlace = { section: number; line: number; name: string }

export function riffsOf(song: Song): RiffPlace[] {
  const played = sectionsPlayed(song)
  return song.sections.flatMap((section, index) => {
    // One that is only named again has the riffs of the one it repeats.
    if (played[index] !== section) return []
    const lines = section.lines.flatMap(({ kind }, line) =>
      kind === 'riff' ? [line] : [],
    )
    const { name = 'Riff' } = section
    return lines.map((line, at) => ({
      section: index,
      line,
      name: lines.length > 1 ? `${name}, ${at + 1}` : name,
    }))
  })
}

export async function makeRiffScore(
  song: Song,
  { section, line }: RiffPlace,
): Promise<Made> {
  return stored(scoreFromRiff(song, { section, line }, newId()))
}

// The words and the chord names of a score, as a song.
export async function makeSong(
  score: Score,
): Promise<{ id: string; told: Told[] }> {
  const { song, told } = songFromScore(score, newId())
  await saveSong(song)
  return { id: song.id, told }
}
