import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  LARGEST_SONG_FILE,
  NewerSongError,
  SongError,
  songFromFile,
  songText,
  songToFile,
  withText,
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
    song: { ...paperKites(), schemaVersion: 3 },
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

test('a song says the newer version only where it has a time to scroll in, which an older Gakufu would drop', () => {
  const versionOf = (song: Song) =>
    JSON.parse(songToFile(song)).song.schemaVersion
  const { duration, ...untimed } = paperKites()
  assert.equal(versionOf(untimed), 1)
  // A song stored before there was a newer version says the older one.
  assert.equal(versionOf({ ...untimed, duration, schemaVersion: 1 }), 2)
  const old = JSON.stringify({
    format: 'gakufu-song',
    song: { ...paperKites(), schemaVersion: 1 },
  })
  assert.deepEqual(songFromFile(old, 'kites'), paperKites())
})

test('a file whose sections are named again so often that drawing them would take long is refused', () => {
  const line = { kind: 'words', text: 'la '.repeat(600), chords: [] }
  const again = (times: number) =>
    refusalOf({
      sections: [
        { name: 'Verse', lines: [line] },
        ...Array.from({ length: times }, () => ({ name: 'Verse', lines: [] })),
      ],
    })
  assert.equal(again(200), 'none')
  assert.equal(
    again(300),
    'This song can’t be kept: its sections are named again too often.',
  )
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

test('a file with two shapes of one chord is refused', () => {
  const shape = { name: 'G', frets: [3, 2, 0, 0, 0, 3] }
  assert.equal(
    refusalOf({ shapes: [shape, { ...shape, frets: [3, 2, 0, 0, 3, 3] }] }),
    'This song can’t be kept: a chord has two shapes.',
  )
})

test('a file larger than any song’s is refused before it is read', () => {
  assert.throws(
    () => songFromFile(' '.repeat(LARGEST_SONG_FILE + 1), 'copy'),
    new SongError('This file is too large to be a song’s.'),
  )
})

test('a line that would be too long to edit as text is refused, and the longest that is not can be edited', () => {
  const words = (length: number) => ({
    kind: 'words',
    text: 'a'.repeat(length),
    chords: Array.from({ length: 200 }, () => ({ at: 0, name: 'Gmaj7' })),
  })
  assert.equal(
    refusalOf(withLine(words(1000))),
    'This song can’t be kept: a line is too long with its chords.',
  )
  assert.equal(
    refusalOf(withLine({ kind: 'remark', text: 'a'.repeat(1999) })),
    'This song can’t be kept: a remark is too long.',
  )
  const file = JSON.stringify({
    format: 'gakufu-song',
    song: { ...paperKites(), ...withLine(words(591)) },
  })
  const song = songFromFile(file, 'copy')
  assert.deepEqual(withText(song, songText(song)).song, song)
})

test('a song’s way back from where it moved is checked as the rest is', () => {
  const unmoved = {
    key: { fifths: 1, mode: 'major' },
    names: ['G', 'am'],
    keyUp: 2,
    namesUp: 2,
  }
  assert.equal(refusalOf({ unmoved }), 'none')
  assert.equal(
    refusalOf({ unmoved: { ...unmoved, names: ['<b>'] } }),
    'This song can’t be kept: a name from before it moved is no chord’s.',
  )
  assert.equal(
    refusalOf({ unmoved: { ...unmoved, keyUp: 12 } }),
    'This song can’t be kept: how far its key is moved is not from 0 to 11.',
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
