import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  NewerSongError,
  SongError,
  songFromFile,
  songToFile,
  type Song,
} from '../src/index.ts'
import { paperKites } from './songs.ts'

// The refusal of a file of the song with some fields as they are here.
function refusalOf(fields: object): string {
  const song = { ...paperKites(), ...fields }
  try {
    songFromFile(JSON.stringify({ format: 'gakufu-song', song }), 'copy')
  } catch (error) {
    if (error instanceof SongError) return error.message
    throw error
  }
  return 'none'
}

function withLine(line: unknown): object {
  return { sections: [{ lines: [line] }] }
}

test('a song’s file gives it back under a new id', () => {
  const song = paperKites()
  assert.deepEqual(songFromFile(songToFile(song), 'copy'), {
    ...song,
    id: 'copy',
  })
})

test('fields that no song has are dropped from its file', () => {
  const song = paperKites()
  const [first, ...others] = song.sections
  const file = JSON.stringify({
    format: 'gakufu-song',
    song: { ...song, owner: 'x', sections: [{ ...first, hue: 3 }, ...others] },
  })
  assert.deepEqual(songFromFile(file, 'kites'), song)
})

test('a title that would be shown as another than it is is made plain', () => {
  const song: Song = { ...paperKites(), title: 'Kites\u202e\n again ' }
  assert.equal(songFromFile(songToFile(song), 'copy').title, 'Kites  again')
})

test('a file of a newer version or of something else is refused in words', () => {
  const newer = JSON.stringify({
    format: 'gakufu-song',
    song: { ...paperKites(), schemaVersion: 2 },
  })
  assert.throws(
    () => songFromFile(newer, 'copy'),
    new NewerSongError(
      'This song was saved by a newer Gakufu than this one can open.',
    ),
  )
  const other = new SongError('This is not a Gakufu song.')
  assert.throws(() => songFromFile('{', 'copy'), other)
  assert.throws(() => songFromFile('{"format":"gakufu"}', 'copy'), other)
  assert.equal(refusalOf({ schemaVersion: 0 }), 'This Gakufu song is damaged.')
})

test('a file with more than a song holds, or with what no song has, is refused', () => {
  const blank = { kind: 'blank' }
  assert.equal(
    refusalOf({ sections: Array.from({ length: 1001 }, () => ({})) }),
    'This song can’t be kept: it has over 1000 sections.',
  )
  assert.equal(
    refusalOf({
      sections: Array.from({ length: 3 }, () => ({
        name: 'Verse',
        lines: Array.from({ length: 9000 }, () => ({
          kind: 'remark',
          text: 'a',
        })),
      })),
    }),
    'This song can’t be kept: it has over 20000 lines.',
  )
  assert.equal(
    refusalOf({ sections: [{ lines: [blank] }] }),
    'This song can’t be kept: a section has no name and no lines.',
  )
  assert.equal(
    refusalOf({ capo: 25 }),
    'This song can’t be kept: the capo is not from 0 to 24.',
  )
  assert.equal(
    refusalOf({ title: 'a'.repeat(1001) }),
    'This song can’t be kept: the title is too long.',
  )
  assert.equal(
    refusalOf(withLine({ kind: 'words', text: 'la\nla', chords: [] })),
    'This song can’t be kept: a line has signs that no line has.',
  )
  assert.equal(
    refusalOf(withLine({ kind: 'riff', text: 'a\n{end_of_tab}\nb' })),
    'This song can’t be kept: a riff has a line that ends it.',
  )
})

test('a chord out of its place or with no chord’s name is refused', () => {
  const refusalOfChords = (...chords: object[]) =>
    refusalOf(withLine({ kind: 'words', text: 'e\u0301te\u0301', chords }))
  assert.equal(
    refusalOfChords({ at: 6, name: 'G' }),
    'This song can’t be kept: the place of chords is not from 0 to 5.',
  )
  // Between a letter and its accent.
  assert.equal(
    refusalOfChords({ at: 1, name: 'G' }),
    'This song can’t be kept: one of its chords is out of place.',
  )
  assert.equal(
    refusalOfChords({ at: 3, name: 'G' }, { at: 2, name: 'C' }),
    'This song can’t be kept: the place of chords is not from 3 to 5.',
  )
  assert.equal(
    refusalOfChords({ at: 0, name: '<b>' }),
    'This song can’t be kept: one of its chords has no chord’s name.',
  )
})
