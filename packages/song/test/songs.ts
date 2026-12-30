import type { Song } from '../src/index.ts'

// A made-up song with one of everything a song can have.
export function paperKites(): Song {
  return {
    id: 'kites',
    schemaVersion: 1,
    title: 'Paper Kites',
    artist: 'The Tea Towels',
    key: { fifths: 3, mode: 'major' },
    tempo: 96,
    duration: 200,
    capo: 2,
    strums: [
      {
        part: 'Verse',
        division: 8,
        strokes: ['down', 'ring', 'down', 'up', 'ring', 'up', 'down', 'up'],
      },
      {
        part: 'Chorus',
        tempo: 100,
        division: 16,
        triplets: true,
        strokes: ['downAccented', 'upMuted', 'muted', 'rest', { code: 7 }],
      },
    ],
    shapes: [
      { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
      { name: 'Em7', frets: [null, 7, 9, 7, 8, 7] },
    ],
    sections: [
      {
        name: 'Intro',
        lines: [{ kind: 'riff', text: 'G\ne|-----3---|\nB|---0-----|' }],
      },
      {
        name: 'Verse 1',
        lines: [
          { kind: 'remark', text: 'softly' },
          {
            kind: 'words',
            text: 'Paper kites above the lane',
            chords: [
              { at: 0, name: 'G' },
              { at: 12, name: 'F' },
            ],
          },
          { kind: 'blank' },
          {
            kind: 'words',
            text: 'Climb again ',
            chords: [
              { at: 6, name: 'F/A', before: '(', after: ')' },
              { at: 12, name: 'D', after: '*' },
            ],
            over: [{ at: 0, text: 'slow' }],
            times: 2,
          },
        ],
      },
      {
        name: 'Chorus',
        times: 2,
        lines: [
          {
            kind: 'chords',
            text: '|  |  (hold) |',
            chords: [
              { at: 2, name: 'F' },
              { at: 5, name: 'C' },
            ],
          },
        ],
      },
      { name: 'Verse 1', lines: [] },
    ],
  }
}
