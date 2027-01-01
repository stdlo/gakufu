import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSong, type Song, type StrumPattern } from '../src/index.ts'
import { countIn, playPattern, playSong, secondsToPlay } from '../src/play.ts'

// A song at 120 quarter notes a minute, so that a measure takes two seconds.
function songOf(text: string, fields: Partial<Song> = {}): Song {
  return { ...readSong(text, 'song').song, tempo: 120, ...fields }
}

// Each chord as its name, where it is written, and when it is on.
function chordsPlayed(song: Song): string[] {
  return playSong(song).chords.map(({ name, place, section, start, end }) =>
    [
      name,
      `${place.section}.${place.line}.${place.chord}`,
      `in ${section}`,
      `${start}-${end}`,
    ].join(' '),
  )
}

function strokesPlayed(song: Song): string[] {
  const { chords, strokes } = playSong(song)
  return strokes.map(({ stroke, chord, start, end }) =>
    [stroke, chords[chord]?.name, `${start}-${end}`].join(' '),
  )
}

const EIGHTHS: StrumPattern = {
  part: '',
  division: 8,
  strokes: ['down', 'ring', 'down', 'up', 'ring', 'up', 'downMuted', 'rest'],
}

test('each chord is on from its place in the measures to the next, through repeats and sections named again', () => {
  const song = songOf(
    [
      '[Verse]',
      'G      D',
      'Paper kites x2',
      '[Chorus]',
      '| C  G | % |',
      '[Verse]',
    ].join('\n'),
  )
  assert.deepEqual(chordsPlayed(song), [
    'G 0.0.0 in 0 0-2',
    'D 0.0.1 in 0 2-4',
    'G 0.0.0 in 0 4-6',
    'D 0.0.1 in 0 6-8',
    'C 1.0.0 in 1 8-9',
    'G 1.0.1 in 1 9-10',
    // The measure before once more, so its chords are the ones that sound.
    'C 1.0.0 in 1 10-11',
    'G 1.0.1 in 1 11-12',
    'G 0.0.0 in 2 12-14',
    'D 0.0.1 in 2 14-16',
    'G 0.0.0 in 2 16-18',
    'D 0.0.1 in 2 18-20',
  ])
})

test('the chords over a riff are played, and its tab is not', () => {
  const song = songOf('Am    C\ne|--0--3--|\nB|--1--1--|\n[Verse]\nG\nla')
  assert.deepEqual(chordsPlayed(song), [
    'Am 0.0.0 in 0 0-2',
    'C 0.0.1 in 0 2-4',
    'G 1.0.0 in 1 4-6',
  ])
})

test('without a pattern each chord is struck once', () => {
  assert.deepEqual(strokesPlayed(songOf('| G  D | C |')), [
    'down G 0-1',
    'down D 1-2',
    'down C 2-4',
  ])
})

test('a pattern is struck over the chords, each stroke until the next, and a chord that comes on under one is struck too', () => {
  const song = songOf('| G  D |', { strums: [EIGHTHS] })
  assert.deepEqual(strokesPlayed(song), [
    'down G 0-0.5',
    'down G 0.5-0.75',
    // It rings into the second half of the measure, where the chord changes.
    'up G 0.75-1',
    'up D 1-1.25',
    'up D 1.25-1.5',
    'downMuted D 1.5-1.75',
  ])
})

test('a pattern by itself is struck twice through, to a click on every beat', () => {
  const triplets: StrumPattern = {
    part: '',
    tempo: 60,
    division: 8,
    triplets: true,
    strokes: ['down', 'ring', 'up', 'down', 'rest', 'rest'],
  }
  const { strokes, beats, secondsInStep, length } = playPattern(
    songOf('G\nla'),
    triplets,
  )
  const inThirds = (seconds: number) => Math.round(seconds * 3)
  assert.equal(inThirds(secondsInStep), 1)
  assert.equal(length, 4)
  assert.deepEqual(
    strokes.map(({ stroke, start, end }) =>
      [stroke, inThirds(start), inThirds(end)].join(' '),
    ),
    ['down 0 2', 'up 2 3', 'down 3 4', 'down 6 8', 'up 8 9', 'down 9 10'],
  )
  assert.deepEqual(beats, [
    { time: 0, isDownbeat: true },
    { time: 1, isDownbeat: false },
    { time: 2, isDownbeat: true },
    { time: 3, isDownbeat: false },
  ])
})

test('as many beats are heard in a minute as the tempo says, which are dotted quarters in 6/8', () => {
  const beatsIn = (beats: number, beatType: number) => {
    const song = songOf('G\nla', { time: { beats, beatType }, tempo: 60 })
    const pattern = { ...EIGHTHS, strokes: EIGHTHS.strokes.slice(0, 6) }
    return [
      playPattern(song, pattern).beats.map(({ time }) => time),
      countIn(song, 0).map(({ time }) => time),
    ]
  }
  assert.deepEqual(beatsIn(6, 8), [
    [0, 1, 2, 3],
    [-2, -1],
  ])
  assert.deepEqual(beatsIn(3, 4), [
    [0, 1, 2, 3, 4, 5],
    [-3, -2, -1],
  ])
})

test('each section is played in its own pattern at that one’s tempo', () => {
  const quarters: StrumPattern = {
    part: 'Chorus',
    tempo: 60,
    division: 4,
    strokes: ['down', 'ring', 'up', 'ring'],
  }
  const song = songOf('[Verse]\nG\nla\n[Chorus]\nC\nla\n[Verse]\nG\nla', {
    strums: [{ ...EIGHTHS, strokes: ['down', 'ring'] }, quarters],
  })
  assert.deepEqual(strokesPlayed(song).slice(3), [
    'down G 1.5-2',
    'down C 2-4',
    'up C 4-6',
    'down G 6-6.5',
    'down G 6.5-7',
    'down G 7-7.5',
    'down G 7.5-8',
  ])
})

test('a song whose repeats make it hours long is refused before it is timed', () => {
  const song = songOf('G\nla')
  const line = { ...song.sections[0]?.lines[0], times: 50 }
  const long = {
    ...song,
    sections: [{ name: 'Verse', times: 99, lines: [line] }],
  } as Song
  assert.throws(() => playSong(long), {
    message: 'This song is too long to play.',
  })
})

test('a song in long measures is refused where it would last as long', () => {
  const song = songOf('G x99\nla', { time: { beats: 64, beatType: 1 } })
  assert.throws(() => playSong(song), {
    message: 'This song is too long to play.',
  })
})

test('a song that names many sections and patterns and plays nothing is read at once', () => {
  const strums = Array.from({ length: 50 }, () => ({
    ...EIGHTHS,
    part: 'p'.repeat(200),
  }))
  const sections = Array.from({ length: 1000 }, () => ({
    name: 'a',
    lines: [],
    times: 99,
  }))
  const from = performance.now()
  assert.equal(secondsToPlay({ ...songOf('G\nla'), strums, sections }), 10)
  // It took over half a minute when each time through was looked up anew.
  assert.ok(performance.now() - from < 5000)
})

test('a section is counted in by the beats of one measure, at its own tempo', () => {
  const song = songOf('Time: 3/4\n\nG\nla')
  assert.deepEqual(countIn(song, 0), [
    { time: -1.5, isDownbeat: true },
    { time: -1, isDownbeat: false },
    { time: -0.5, isDownbeat: false },
  ])
  const inEighths = songOf('G\nla', { time: { beats: 6, beatType: 8 } })
  assert.deepEqual(countIn(inEighths, 0), [
    { time: -1, isDownbeat: true },
    { time: -0.5, isDownbeat: false },
  ])
})

test('a song takes as long as it says, or else as its measures do, those of its riffs among them', () => {
  const verse = '[Verse]\nG  D  C  G\nla la la la\nG  D  C  G\nla la la la\n'
  assert.equal(secondsToPlay(songOf(verse)), 16)
  assert.equal(secondsToPlay(songOf(verse, { tempo: 60 })), 32)
  assert.equal(secondsToPlay(songOf(verse, { duration: 200 })), 200)
  const riff = 'e|--0--3--|--5--3--|\nB|--1--1--|--1--1--|\n'
  assert.equal(secondsToPlay(songOf(`${verse}[Outro]\n${riff}`)), 20)
  // Nothing is over before a person has found the button that stops it.
  assert.equal(secondsToPlay(songOf('G\nla')), 10)
})
