import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chordNames,
  keyOf,
  heldName,
  moveChordAt,
  newSong,
  readSong,
  renameChord,
  renameChordAt,
  shownName,
  shownSong,
  SongError,
  songFromFile,
  songText,
  songToFile,
  transposeSong,
  withCapo,
  withFields,
  withoutChordAt,
  withoutLine,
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

const INTRO = [
  '[Intro]',
  'Am    C  |  F   x2',
  'e|--0---3-|--1--|',
  'B|--1---1-|--1--|',
  '   Q   E    Q',
].join('\n')

function introOf(song: Song): string[] {
  const [line] = song.sections[0]?.lines ?? []
  return line?.kind === 'riff' ? line.text.split('\n') : []
}

test('the chord names over a riff move with the others, each in its column, and its frets stay and are told of', () => {
  const song = songOf(`${INTRO}\n[Verse]\nAm   F\nla la`)
  assert.deepEqual(chordNames(song), ['Am', 'C', 'F'])
  const { song: up, told } = transposeSong(song, 1)
  assert.deepEqual(introOf(up), [
    'Bbm   Db |  Gb  x2',
    ...introOf(song).slice(1),
  ])
  assert.deepEqual(chordNames(up), ['Bbm', 'Db', 'Gb'])
  assert.deepEqual(told, RIFF_STAYS)
  assert.deepEqual(introOf(transposeSong(up, -1).song), introOf(song))
})

test('names over a riff that stand too close for longer ones push what comes after them no further than they must', () => {
  const song = songOf('Key: C\n\nC D E   F|G\ne|--0--|\nB|--1--|')
  assert.equal(introOf(transposeSong(song, 1).song)[0], 'Db Eb F Gb|Ab')
})

test('note lengths and strokes over a riff are no chords, though they have the same letters', () => {
  const rows = 'Q  E  E\nD  D  U  D\ne|--0--|\nB|--1--|'
  const song = songOf(`{sot}\n${rows}\nE -------\n{eot}\n\nG\nla`)
  assert.deepEqual(chordNames(song), ['G'])
  assert.deepEqual(introOf(transposeSong(song, 2).song), introOf(song))
})

test('one chord is made another over a riff too, everywhere or at one place', () => {
  const song = songOf(`${INTRO}\n[Verse]\nF    F\nla la`)
  const everywhere = renameChord(song, 'F', 'Fmaj7')
  assert.equal(introOf(everywhere)[0], 'Am    C  |  Fmaj7 x2')
  assert.deepEqual(chordNames(everywhere), ['Am', 'C', 'Fmaj7'])
  const place = { section: 0, line: 0, chord: 1 }
  const once = renameChordAt(song, place, 'C7')
  assert.equal(introOf(once)[0], 'Am    C7 |  F   x2')
  assert.deepEqual(chordNames(once), ['Am', 'C7', 'F'])
})

test('a name that is no chord’s known here moves by its root, and keeps the rest', () => {
  const song = songOf(
    '[Verse]\nam  F  G△7  (em)\nla la la la la\n[am/g]la [g]la [F]la\nG  C7(no3rd)  (dm x2)  D',
  )
  const { song: up, told } = transposeSong(song, 2)
  assert.equal(
    songText(up),
    [
      '[Verse]',
      'bm  G  A△7  (f#m)',
      'la la la la la',
      '[*bm/a]la [*A]la [G]la',
      'A  D7(no3rd)  (em x2)  E',
    ].join('\n'),
  )
  assert.deepEqual(told, [])
  assert.deepEqual(transposeSong(up, -2).song.sections, song.sections)
})

test('what may name a chord and can’t be moved with the others is told of, and words are not', () => {
  const song = songOf(
    'G  H7  (hold D)  G+F#  C  D\nla la la\nG  Fine  C  (I am)  D.S.  D\nla la\ndm  am',
  )
  const { song: up, told } = transposeSong(song, 2)
  assert.deepEqual(
    up.sections.flatMap(({ lines }) =>
      lines.flatMap((line) =>
        line.kind === 'words' ? (line.over ?? []).map(({ text }) => text) : [],
      ),
    ),
    ['H7', '(hold D)', 'A+F#', 'Fine', '(I am)', 'D.S.'],
  )
  assert.deepEqual(told, [
    { what: '“H7”, which stays as it is', count: 1 },
    { what: '“(hold D)”, which stays as it is', count: 1 },
    { what: '“G+F#”, moved by its first note alone', count: 1 },
    { what: '“dm  am”, which stays as it is', count: 1 },
  ])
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

test('a chord typed as it sounds is held in the shape that sounds so over the capo', () => {
  const song = songOf('Capo 2\nKey: A\n\nG  D/F#  C\nla la la')
  assert.equal(heldName(song, 'sounding')('Dmaj7'), 'Cmaj7')
  assert.equal(heldName(song, 'sounding')('E/G#'), 'D/F#')
  assert.equal(heldName(song, 'shapes')('Dmaj7'), 'Dmaj7')
})

test('a song shown as it sounds has the names over its riffs and those not known as they sound too', () => {
  const song = songOf(`Capo 2\nKey: B\n\n${INTRO}\n[Verse]\nam  F  C\nla la la`)
  const shown = shownSong(song, 'sounding')
  assert.equal(introOf(shown)[0], 'Bm    D  |  G   x2')
  assert.equal(
    songText({ sections: shown.sections.slice(1) }),
    '[Verse]\nbm  G  D\nla la la',
  )
  assert.deepEqual(shownSong(song, 'shapes'), song)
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

test('the chord at one place moves by a semitone, spelled for the key, and every other stays', () => {
  const song = songOf('Key: F\n\nF   Gm/Bb\nla  la')
  const place = { section: 0, line: 0, chord: 1 }
  assert.deepEqual(chordNames(moveChordAt(song, place, 1)), ['F', 'Abm/B'])
  assert.deepEqual(chordNames(moveChordAt(song, place, -2)), ['F', 'Fm/Ab'])
  assert.throws(
    () => moveChordAt(song, { ...place, chord: 2 }, 1),
    new RangeError('No chord at this place of the song'),
  )
})

test('the chord at one place is taken away over words, among chords alone, and over a riff', () => {
  const song = songOf(
    '[Verse]\nG   Em\nla  la\n\n[Intro]\nC  D\n\n[Riff]\nAm  G\ne|-0-2-|\nB|-1-3-|',
  )
  const without = (section: number, chord: number) =>
    songText(withoutChordAt(song, { section, line: 0, chord }))
  assert.match(without(0, 0), /^\[Verse\]\n {4}Em\nla {2}la\n/)
  assert.match(without(1, 1), /\[Intro\]\nC *\n/)
  assert.match(without(2, 0), /\[Riff\]\n {4}G\ne\|-0-2-\|\n/)
})

test('chords that stand alone have no line once the last is taken away, and a section none once its last line is', () => {
  const song = songOf('[Verse]\nla la\nlo lo\n\n[Intro]\nC\n\n[Verse 2]\nle le')
  const intro = { section: 1, line: 0 }
  const names = ({ sections }: Song) => sections.map(({ name }) => name)
  assert.deepEqual(names(withoutChordAt(song, { ...intro, chord: 0 })), [
    'Verse',
    'Verse 2',
  ])
  assert.deepEqual(names(withoutLine(song, intro)), ['Verse', 'Verse 2'])
  assert.equal(
    songText(withoutLine(song, { section: 0, line: 0 })),
    '[Verse]\nlo lo\n\n[Intro]\nC\n\n[Verse 2]\nle le',
  )
})

test('an empty song is a whole one, to be filled in as text', () => {
  const song = newSong('new')
  assert.deepEqual(songFromFile(songToFile(song), 'new'), song)
  const { song: filled } = withText(song, 'G  D\nla la')
  assert.deepEqual(chordNames(filled), ['G', 'D'])
})

test('the fields of a song are set by themselves, taken away, or refused as in a file', () => {
  const song = paperKites()
  const { artist: _, ...rest } = song
  assert.deepEqual(
    withFields(song, { title: ' Kites\n', tempo: 80, artist: undefined }),
    { ...rest, title: 'Kites', tempo: 80 },
  )
  assert.throws(
    () => withFields(song, { tempo: 0 }),
    new SongError('This song can’t be kept: the tempo is not from 1 to 1000.'),
  )
  assert.throws(
    () => withFields(song, { title: 'a'.repeat(1001) }),
    new SongError('This song can’t be kept: the title is too long.'),
  )
})

test('a moved song given another key is written as that key has it from then on', () => {
  const up = transposeSong(songOf('Key: G\n\nG  A#\nla la'), 1).song
  const back = (song: Song) => chordNames(transposeSong(song, -1).song)
  assert.deepEqual(back(withFields(up, { title: 'Kites' })), ['G', 'A#'])
  const inDFlat = withFields(up, { key: { fifths: -5, mode: 'major' } })
  assert.deepEqual(back(inDFlat), ['G', 'Bb'])
})
