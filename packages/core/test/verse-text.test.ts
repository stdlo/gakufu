import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventAt,
  holdAlongSlurs,
  layVerses,
  newScore,
  scoreFromFile,
  scoreToFile,
  readVerses,
  setLyric,
  shiftVerse,
  sungNeighbour,
  splitWords,
  sungPlaces,
  versesText,
  type DurationBase,
  type Event,
  type EventRef,
  type Score,
  type Step,
} from '../src/index.ts'

const VOICE = { part: 0, staff: 0, measure: 0, voice: 0 }
const BASES: Record<string, DurationBase> = {
  h: 'half',
  q: 'quarter',
  e: 'eighth',
}

// 'G4/h' is a half note and 'r/q' a quarter rest. '~' after a note ties it
// on, '(' before one starts a slur, and ')' after one ends it.
function event(token: string): Event {
  const [, name = '', length = ''] = /^\(?(\w+)\/(\w)~?\)?$/.exec(token) ?? []
  const note = {
    step: name.charAt(0) as Step,
    alter: 0 as const,
    octave: Number(name.charAt(1)),
  }
  const notes = token.includes('~') ? [{ ...note, tieToNext: true }] : [note]
  return {
    duration: { base: BASES[length] ?? 'quarter', dots: 0 },
    notes: name === 'r' ? [] : notes,
    ...(token.startsWith('(') ? { slurStart: true } : {}),
    ...(token.endsWith(')') ? { slurEnd: true } : {}),
  }
}

// A recorder score with these measures, written as 'D4/q | G4/h A4/q'.
function tune(measures: string): Score {
  const written = measures.split(' | ')
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: written.length,
  })
  return {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map((measure, index) => ({
          ...measure,
          voices: [{ events: (written[index] ?? '').split(' ').map(event) }],
        })),
      })),
    })),
  }
}

// The first voice's words in one verse, a measure at a time: 'me' for a
// syllable, 'a-' for one whose word goes on, and '.' for nothing.
function wordsOn(score: Score, verse = 1): string {
  return (score.parts[0]?.staves[0]?.measures ?? [])
    .map(({ voices }) =>
      (voices[0]?.events ?? [])
        .map(({ lyrics }) => {
          const lyric = lyrics?.find((found) => found.verse === verse)
          return lyric ? lyric.text + (lyric.hyphenAfter ? '-' : '') : '.'
        })
        .join(' '),
    )
    .join(' | ')
}

function laid(score: Score, text: string): Score {
  return layVerses(score, sungPlaces(score, VOICE), readVerses(text))
}

function at(measure: number, event: number): EventRef {
  return { ...VOICE, measure, event }
}

// A pickup, a slurred melisma, a note tied over a barline, and a rest.
const GRACE = tune(
  'D4/q | G4/h (B4/e G4/e) | B4/h A4/q | D5/h~ | D5/q r/q B4/q',
)

test('a verse typed as words goes on the notes a syllable a note, past a rest and a note tied from the one before', () => {
  assert.equal(
    wordsOn(laid(GRACE, 'A-ma-zing grace how sweet the sound')),
    'A- | ma- zing grace | how sweet | the | . . sound',
  )
})

test('an underscore holds the syllable before for one more note, and a star passes a note', () => {
  assert.equal(
    wordsOn(laid(GRACE, 'A-ma-zing_ grace how * sweet')),
    'A- | ma- zing . | grace how | . | . . sweet',
  )
  assert.equal(
    wordsOn(laid(GRACE, '* glo-_ri-_a')),
    '. | glo- . ri- | . a | . | . . .',
  )
})

test('a line break is a space, and a blank line starts the next verse at the first note', () => {
  const two = laid(GRACE, 'A-ma-zing_\ngrace\n\n’Twas grace that_ taught')
  assert.equal(wordsOn(two, 1), 'A- | ma- zing . | grace . | . | . . .')
  assert.equal(wordsOn(two, 2), '’Twas | grace that . | taught . | . | . . .')
})

test('a tilde is a space between words under one note, and a backslash makes a mark a letter', () => {
  const score = laid(GRACE, 'A~ma-zing so\\-so \\* x\\_y')
  assert.equal(wordsOn(score), 'A ma- | zing so-so * | x_y . | . | . . .')
})

test('hyphens that stand alone carry a word on, and a second hyphen in a word holds its syllable', () => {
  assert.equal(
    wordsOn(laid(GRACE, 'Ky -- ri -- e')),
    'Ky- | ri- e . | . . | . | . . .',
  )
  assert.equal(
    wordsOn(laid(GRACE, 'syll-a--ble')),
    'syll- | a- . ble | . . | . | . . .',
  )
})

test('a hyphen after an underscore carries on the syllable that is held', () => {
  assert.equal(
    wordsOn(laid(GRACE, 'glo_-ri-a')),
    'glo- | . ri- a | . . | . | . . .',
  )
  assert.equal(
    wordsOn(laid(GRACE, 'glo_ - ri')),
    'glo- | . ri . | . . | . | . . .',
  )
})

test('verses and letters past what a file can hold are left out, so that the file opens again', () => {
  const verses = Array.from({ length: 21 }, (_, index) => `la${index + 1}`)
  const long = laid(GRACE, verses.join('\n\n').replace('la1', 'o'.repeat(1001)))
  const opened = scoreFromFile(scoreToFile(long), 'copy')
  assert.equal(wordsOn(opened, 1).split(' ')[0]?.length, 1000)
  assert.equal(wordsOn(opened, 20).split(' ')[0], 'la20')
  assert.equal(wordsOn(opened, 21).split(' ')[0], '.')
})

test('words past the last note are left out', () => {
  const short = tune('C4/q D4/q E4/q')
  assert.equal(wordsOn(laid(short, 'one two three four five')), 'one two three')
})

test('a verse is read back as it was typed, a syllable held under a slur or under none', () => {
  const text = 'A-ma-zing_ grace_ * sweet\n\n’Twas grace that_ taught my'
  const score = laid(GRACE, text)
  assert.equal(versesText(score, sungPlaces(score, VOICE)), text)
})

test('a held syllable says how many notes it is held over, and the notes are left as they were', () => {
  const score = laid(GRACE, 'A-ma-zing_ grace_ * sweet')
  assert.deepEqual(eventAt(score, at(1, 1)).lyrics, [
    { verse: 1, text: 'zing', heldOver: 1 },
  ])
  assert.deepEqual(eventAt(score, at(2, 0)).lyrics, [
    { verse: 1, text: 'grace', heldOver: 1 },
  ])
  assert.deepEqual(laid(score, ''), GRACE)
})

test('a syllable typed over a held one is held as long', () => {
  const score = setLyric(laid(GRACE, 'A-ma-zing_ grace'), at(1, 1), 1, 'zang')
  assert.equal(versesText(score, sungPlaces(score, VOICE)), 'A-ma-zang_ grace')
})

test('a held syllable is cut short by a word typed on a note it was held over', () => {
  const score = setLyric(laid(GRACE, 'Oh___ my'), at(1, 1), 1, 'dear')
  assert.equal(versesText(score, sungPlaces(score, VOICE)), 'Oh_ dear * my')
})

test('a verse with no words before one that has some is read as a star', () => {
  const score = setLyric(GRACE, at(0, 0), 2, 'Oh')
  assert.equal(versesText(score, sungPlaces(score, VOICE)), '*\n\nOh')
})

test('words under one note are read with tildes, and their own hyphens with backslashes', () => {
  const score = setLyric(GRACE, at(0, 0), 1, 'A-maz ing')
  assert.equal(versesText(score, sungPlaces(score, VOICE)), 'A\\-maz~ing')
})

test('whatever space an import left in the words under one note is read as a tilde', () => {
  const score = setLyric(GRACE, at(0, 0), 1, 'one\u00a0two\nthree')
  assert.equal(versesText(score, sungPlaces(score, VOICE)), 'one~two~three')
})

test('a syllable too many is mended in the text, and the words after it fall back into place', () => {
  const wrong = laid(GRACE, 'A-ma-zing grace how sweet the sound')
  const places = sungPlaces(wrong, VOICE)
  assert.equal(versesText(wrong, places), 'A-ma-zing grace how sweet the sound')
  const mended = layVerses(
    wrong,
    places,
    readVerses('A-ma-zing_ grace how sweet the'),
  )
  assert.equal(wordsOn(mended), 'A- | ma- zing . | grace how | sweet | . . the')
})

test('a text for some of the notes changes only those', () => {
  const whole = laid(GRACE, 'A-ma-zing_ grace how sweet the')
  const some = sungPlaces(whole, VOICE, { from: at(2, 0), to: at(2, 1) })
  assert.equal(versesText(whole, some), 'grace how')
  assert.equal(
    wordsOn(layVerses(whole, some, readVerses('love so'))),
    'A- | ma- zing . | love so | sweet | . . the',
  )
})

test('a text for some of the notes holds on the syllable before them, or ends its hold', () => {
  const whole = laid(GRACE, 'A-ma-zing_ grace how')
  const some = sungPlaces(whole, VOICE, { from: at(1, 2), to: at(2, 1) })
  const textOf = (score: Score) => versesText(score, sungPlaces(score, VOICE))
  assert.equal(versesText(whole, some), '_ grace how')
  assert.equal(
    textOf(layVerses(whole, some, readVerses('_ _ so'))),
    'A-ma-zing__ so',
  )
  assert.equal(
    textOf(layVerses(whole, some, readVerses('love is so'))),
    'A-ma-zing love is so',
  )
})

test('the rests of a lead sheet that have words are places, and the others are not', () => {
  const sheet = setLyric(
    setLyric(tune('r/q r/q r/q | r/h r/q'), at(0, 0), 1, 'Amazing'),
    at(1, 1),
    1,
    'grace',
  )
  assert.deepEqual(sungPlaces(sheet, VOICE), [at(0, 0), at(1, 1)])
  assert.equal(
    wordsOn(
      layVerses(sheet, sungPlaces(sheet, VOICE), readVerses('How sweet')),
    ),
    'How . . | . sweet',
  )
})

test('a verse moves one note later from a note on, and back', () => {
  const score = laid(GRACE, 'A-ma-zing grace how sweet')
  const later = shiftVerse(score, at(1, 2), 1, 1)
  assert.ok(later)
  assert.equal(wordsOn(later), 'A- | ma- zing . | grace how | sweet | . . .')
  const back = shiftVerse(later, at(2, 0), 1, -1)
  assert.ok(back)
  assert.equal(wordsOn(back), wordsOn(score))
})

test('a held syllable is held as long after its verse moves a note later or earlier, and a note longer or shorter when the move starts on a note it is held over', () => {
  const textOf = (score: Score | undefined) =>
    score && versesText(score, sungPlaces(score, VOICE))
  const score = laid(GRACE, 'A-ma-zing_ grace')
  const later = shiftVerse(score, at(1, 1), 1, 1)
  assert.equal(textOf(later), 'A-ma- * zing_ grace')
  assert.equal(
    textOf(later && shiftVerse(later, at(1, 2), 1, -1)),
    textOf(score),
  )
  const longer = shiftVerse(score, at(1, 2), 1, 1)
  assert.equal(textOf(longer), 'A-ma-zing__ grace')
  assert.equal(
    textOf(longer && shiftVerse(longer, at(2, 0), 1, -1)),
    textOf(score),
  )
})

test('a verse is not moved off the last note, nor onto a word', () => {
  const full = laid(GRACE, 'A-ma-zing_ grace how sweet the')
  assert.equal(shiftVerse(full, at(2, 0), 1, 1), undefined)
  assert.equal(shiftVerse(full, at(2, 1), 1, -1), undefined)
  assert.equal(shiftVerse(full, at(0, 0), 1, -1), undefined)
})

test('moving one verse leaves the others where they are', () => {
  const two = laid(GRACE, 'A-ma-zing\n\n’Twas grace that')
  const moved = shiftVerse(two, at(0, 0), 2, 1)
  assert.ok(moved)
  assert.equal(wordsOn(moved, 1), 'A- | ma- zing . | . . | . | . . .')
  assert.equal(wordsOn(moved, 2), '. | ’Twas grace that | . . | . | . . .')
})

test('the next place for a word is past a rest and a note tied from the one before, in both directions', () => {
  assert.deepEqual(sungNeighbour(GRACE, at(3, 0), 1), at(4, 2))
  assert.deepEqual(sungNeighbour(GRACE, at(4, 2), -1), at(3, 0))
  assert.equal(sungNeighbour(GRACE, at(4, 2), 1), undefined)
})

test('each token says where it is written in the text', () => {
  assert.deepEqual(readVerses('A-ma_ *\n\nOh'), [
    [
      { kind: 'syllable', text: 'A', hyphenAfter: true, at: 0 },
      { kind: 'syllable', text: 'ma', hyphenAfter: false, at: 2 },
      { kind: 'held', at: 4 },
      { kind: 'passed', at: 6 },
    ],
    [{ kind: 'syllable', text: 'Oh', hyphenAfter: false, at: 9 }],
  ])
})

test('a syllable is held along each slur where the text is asked to be, in every verse', () => {
  const places = sungPlaces(GRACE, VOICE)
  const held = holdAlongSlurs(
    GRACE,
    places,
    'A-ma-zing grace how\n\n’Twas grace that taught my',
  )
  assert.equal(held, 'A-ma-zing_ grace how\n\n’Twas grace that_ taught my')
  assert.equal(holdAlongSlurs(GRACE, places, held), held)
  // Inside a word the underscore goes after the hyphen.
  assert.equal(holdAlongSlurs(GRACE, places, 'O glo-ri-a'), 'O glo-ri-_a')
  // After a hyphen that stands alone it stands apart, to be one mark.
  assert.equal(
    holdAlongSlurs(GRACE, places, 'O glo -- ri -- a'),
    'O glo -- ri -- _ a',
  )
})

test('a verse that starts in the middle of a slur keeps its first syllable on its first note, in every verse', () => {
  const places = sungPlaces(GRACE, VOICE, { from: at(1, 2), to: at(4, 2) })
  const text = 'one two\n\nthree four'
  assert.equal(holdAlongSlurs(GRACE, places, text), text)
  assert.equal(holdAlongSlurs(GRACE, places, `\n\n${text}`), `\n\n${text}`)
})

test('words without hyphens are cut into the syllables they are sung to', () => {
  assert.equal(
    splitWords(
      'Amazing grace, how sweet the sound that saved a wretch like me',
    ),
    'A-ma-zing grace, how sweet the sound that saved a wretch like me',
  )
  assert.equal(
    splitWords('how precious did that grace appear the hour I first believed'),
    'how pre-cious did that grace ap-pear the hour I first be-lieved',
  )
  assert.equal(
    splitWords('Glory, holy table; dying voices surely comes they'),
    'Glo-ry, ho-ly ta-ble; dy-ing voi-ces sure-ly comes they',
  )
})

test('a word that says how it is sung is not cut again', () => {
  const said = "A-mazing heav’n o'er pow_ so~lovely \\-wonder *"
  assert.equal(splitWords(said), said)
})

test('a word with an accented letter is not cut', () => {
  const said = 'éternité señorita de\u0301ja'
  assert.equal(splitWords(said), said)
})
