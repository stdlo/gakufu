import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chordNames,
  keyOf,
  readSong,
  renameChord,
  renameChordAt,
  shownName,
  SongError,
  songFromFile,
  songText,
  songToFile,
  transposeSong,
  withCapo,
  withText,
  type Song,
} from '../src/index.ts'
import { paperKites } from './songs.ts'

function songOf(text: string): Song {
  return readSong(text, 'song').song
}

const RIFF_STAYS = [
  { what: 'Riffs of tab, whose frets stay as they are', count: 1 },
]

test('a transposed song’s chords are spelled for its new key, basses too', () => {
  const song = songOf('Key: G\n\nG  D/F#  Em  C  F  N.C.\nla la la')
  const up = transposeSong(song, 1).song
  assert.deepEqual(up.key, { fifths: -4, mode: 'major' })
  assert.deepEqual(chordNames(up), ['Ab', 'Eb/G', 'Fm', 'Db', 'Gb', 'N.C.'])
  const down = transposeSong(song, -3).song
  assert.deepEqual(down.key, { fifths: 4, mode: 'major' })
  assert.deepEqual(chordNames(down), ['E', 'B/D#', 'C#m', 'A', 'D', 'N.C.'])
})

test('a song with no key given is transposed from the one its chords fit', () => {
  const song = songOf('C  F  G  Am\nla la la')
  assert.deepEqual(keyOf(song), { fifths: 0, mode: 'major' })
  const { song: moved } = transposeSong(song, 3)
  assert.deepEqual(moved.key, { fifths: -3, mode: 'major' })
  assert.deepEqual(chordNames(moved), ['Eb', 'Ab', 'Bb', 'Cm'])
})

test('a song moved there and back has the names it started with, however they were written', () => {
  const song = songOf('Key: G\n\nG  Bb  A#  Eb/G  C#dim  F#\nla la la')
  const up = transposeSong(song, 1).song
  assert.deepEqual(chordNames(up), ['Ab', 'B', 'E/G#', 'Ddim', 'G'])
  const kept = songFromFile(songToFile(up), 'song')
  assert.deepEqual(transposeSong(kept, -1).song, song)
  const overCapo = withCapo(transposeSong(up, 4).song, 5, 'sound').song
  assert.deepEqual(withCapo(overCapo, 0, 'shapes').song, song)
})

test('a key with as many sharps as flats comes back as it was given', () => {
  const song = songOf('Key: Gb\n\nGb  B  Db\nla la la')
  assert.deepEqual(transposeSong(transposeSong(song, 5).song, 7).song, song)
})

test('a chord new to a moved song moves back with the others', () => {
  const up = transposeSong(songOf('Key: G\n\nG  Bb\nla la'), 1).song
  const edited = withText(up, 'Ab  B  Gb\nla la la').song
  const back = transposeSong(edited, -1).song
  assert.deepEqual(chordNames(back), ['G', 'Bb', 'F'])
})

test('transposing leaves the riffs of tab and says so', () => {
  const song = paperKites()
  const { song: moved, told } = transposeSong(song, 2)
  assert.deepEqual(moved.sections[0], song.sections[0])
  assert.deepEqual(told, RIFF_STAYS)
})

test('a capo moved for the same sound has other shapes under it, and one moved with its shapes another key', () => {
  // These shapes over a capo at 2 sound as A, E, and D.
  const song = songOf('Capo 2\nKey: A\n\nG  D  C\nla la la')
  const { song: sameSound } = withCapo(song, 0, 'sound')
  assert.equal(sameSound.capo, undefined)
  assert.deepEqual(sameSound.key, { fifths: 3, mode: 'major' })
  assert.deepEqual(chordNames(sameSound), ['A', 'E', 'D'])
  const { song: sameShapes } = withCapo(song, 3, 'shapes')
  assert.equal(sameShapes.capo, 3)
  assert.deepEqual(sameShapes.key, { fifths: -2, mode: 'major' })
  assert.deepEqual(chordNames(sameShapes), ['G', 'D', 'C'])
  assert.deepEqual(withCapo(paperKites(), 4, 'sound').told, RIFF_STAYS)
  assert.throws(
    () => withCapo(song, 13, 'sound'),
    new SongError('A capo goes from fret 1 to 12.'),
  )
})

test('the chords over a capo are shown as the shapes held or as they sound', () => {
  const song = songOf('Capo 2\nKey: A\n\nG  D/F#  C\nla la la')
  const names = chordNames(song)
  assert.deepEqual(names.map(shownName(song, 'shapes')), ['G', 'D/F#', 'C'])
  assert.deepEqual(names.map(shownName(song, 'sounding')), ['A', 'E/G#', 'D'])
})

test('one chord is made another at every place it stands, and no other chord with it', () => {
  const song = renameChord(paperKites(), 'F', 'Fmaj7')
  assert.equal(
    songText({ sections: song.sections.slice(1, 3) }),
    [
      '[Verse 1]',
      '# softly',
      'G           Fmaj7',
      'Paper kites above the lane',
      '',
      'slow  (F/A) D*',
      'Climb again  x2',
      '',
      '[Chorus] x2',
      '| Fmaj7 | C (hold) |',
    ].join('\n'),
  )
})

test('one chord is made another at one place, with the signs round it', () => {
  const song = paperKites()
  const place = { section: 1, line: 3, chord: 0 }
  const line = renameChordAt(song, place, 'Am7').sections[1]?.lines[3]
  assert.deepEqual(line, {
    kind: 'words',
    text: 'Climb again ',
    chords: [
      { at: 6, name: 'Am7', before: '(', after: ')' },
      { at: 12, name: 'D', after: '*' },
    ],
    over: [{ at: 0, text: 'slow' }],
    times: 2,
  })
  assert.throws(
    () => renameChordAt(song, place, 'loud'),
    new SongError('“loud” is no chord’s name. Write it as “Fmaj7”.'),
  )
})
