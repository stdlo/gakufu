import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateSync, strToU8 } from 'fflate'
import {
  guitarStudy,
  isScoreLink,
  newScore,
  odeToJoy,
  scoreFromLink,
  ScoreLinkError,
  scoreToLink,
  unsureOfTakes,
  writeTake,
  type Event,
  type Instrument,
  type MeasureMeta,
  type Part,
  type Score,
} from '../src/index.ts'
import { hashOf } from '../src/hash.ts'

const TIME = { beats: 4, beatType: 4 }
const KEY = { fifths: -3, mode: 'minor' } as const

// A score of one instrument, with these events in its first measure and
// everything a measure can carry over the others.
function marked(part: Omit<Part, 'staves'>, events: Event[]): Score {
  const rest: Event = { duration: { base: 'whole', dots: 0 }, notes: [] }
  const measures: MeasureMeta[] = [
    {
      time: TIME,
      key: KEY,
      pickup: true,
      tempo: 90.5,
      tempoBeat: { base: 'quarter', dots: 1 },
      tempoWords: 'Allegro',
      segno: true,
      repeatStart: true,
    },
    { time: TIME, key: KEY, toCoda: true, ending: [1, 3], repeatEnd: true },
    { time: TIME, key: KEY, fine: true, tempoWords: 'rit.', ending: [2] },
    { time: TIME, key: KEY, coda: true, jump: 'dsAlCoda' },
  ]
  return {
    id: 'every-mark',
    schemaVersion: 1,
    title: '楽譜 “Études” 🎼',
    composer: 'Frédéric Chopin',
    measures,
    parts: [
      {
        ...part,
        staves: [
          {
            measures: measures.map((_, index) => ({
              clef: 'treble',
              voices: index === 0 ? [{ events }] : [{ events: [rest] }],
            })),
          },
        ],
      },
    ],
  }
}

const EVERY_MARK: Omit<Event, 'duration' | 'notes'> = {
  articulations: ['staccato', 'accent', 'tenuto', 'marcato'],
  dynamic: 'mf',
  chordSymbol: 'F♯m7♭5/C',
  lyrics: [
    { verse: 1, text: 'Freu', hyphenAfter: true },
    { verse: 2, text: 'Été' },
  ],
  slurStart: true,
  slurEnd: true,
  fermata: true,
  fermataSide: 'below',
  hairpinStart: 'crescendo',
  hairpinEnd: true,
}

const PIANO = marked({ instrument: 'piano', showNoteNames: true }, [
  {
    ...EVERY_MARK,
    pedalStart: true,
    pedalEnd: true,
    duration: { base: 'eighth', dots: 0, tuplet: { actual: 3, normal: 2 } },
    notes: [
      { step: 'C', alter: -2, octave: 4, tieToNext: true, finger: 1 },
      { step: 'E', alter: 2, octave: 4, finger: 5, fingerSide: 'below' },
    ],
  },
])

const GUITAR = marked(
  {
    instrument: 'guitar',
    tuning: [38, 45, 50, 55, 59, 64],
    capo: 2,
    showTab: true,
  },
  [
    {
      ...EVERY_MARK,
      duration: { base: '64th', dots: 2 },
      notes: [
        {
          step: 'E',
          alter: 0,
          octave: 4,
          string: 1,
          fret: 0,
          finger: 0,
          pluck: 'a',
          pluckSide: 'below',
        },
      ],
    },
  ],
)

const RECORDER = marked(
  {
    instrument: 'recorder',
    recorder: { size: 'alto', system: 'german' },
    showFingerings: true,
  },
  [
    {
      ...EVERY_MARK,
      duration: { base: 'half', dots: 1 },
      notes: [{ step: 'B', alter: -1, octave: 5 }],
    },
  ],
)

test('a score comes out of its link as it went in, with every mark, for each instrument', () => {
  for (const score of [PIANO, GUITAR, RECORDER, odeToJoy(), guitarStudy()]) {
    assert.deepEqual(scoreFromLink(scoreToLink(score)), score)
  }
})

test('a second voice comes out of a link with the time it leaves unprinted', () => {
  const quarter = { base: 'quarter', dots: 0 } as const
  const score = structuredClone(PIANO)
  score.parts[0]?.staves[0]?.measures[1]?.voices.push({
    events: [
      { duration: quarter, notes: [], hidden: true },
      { duration: quarter, notes: [{ step: 'G', alter: 0, octave: 3 }] },
    ],
  })
  assert.deepEqual(scoreFromLink(scoreToLink(score)), score)
})

test('a link leaves out what was unsure to its writer and the places on their pages', () => {
  const take = {
    notes: [{ midi: 60, start: 0, end: 1, isUnsure: true }],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  const heard = writeTake(odeToJoy(), take, first)
  assert.equal(unsureOfTakes(heard).length, 1)
  const read = {
    ...heard,
    measures: heard.measures.map((meta, recognized) => ({
      ...meta,
      recognized,
    })),
  }
  const opened = scoreFromLink(scoreToLink(read))
  assert.deepEqual(unsureOfTakes(opened), [])
  assert.deepEqual(opened.measures, odeToJoy().measures)
  assert.deepEqual(
    opened.parts[0]?.staves[0]?.measures[0]?.voices,
    heard.parts[0]?.staves[0]?.measures[0]?.voices,
  )
})

test('a link is a fragment of characters that no chat or address changes', () => {
  for (const score of [PIANO, GUITAR, RECORDER]) {
    assert.match(
      scoreToLink(score),
      /^#\/shared\/1\/every-mark\/[\w-]+\/[\da-f]{8}$/,
    )
  }
  assert.equal(isScoreLink(scoreToLink(PIANO)), true)
  assert.equal(isScoreLink('#/score/every-mark'), false)
  assert.equal(isScoreLink('#/'), false)
})

function tune(instrument: Instrument): Score {
  return newScore({
    id: 'tune',
    title: 'Tune',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: 1,
  })
}

// Links already sent must go on opening, however the app comes to write them.
test('a link of the first format opens', () => {
  assert.deepEqual(
    scoreFromLink(
      '#/shared/1/tune/vVBLTsQwDL2L11mAYIF6jhEbxMKdukyYJu44TqVS9e7YmUqIC4yycZ7fx_YGI0tChQ6-8FrHCgHKmYWg2yAOBjfgQgnfSUrkDN1zAI06GQVONZMRZhQt0H2YJBeVmii7o5A5DSRuobjQnZIIS5Xjc55oNKYK9RO9LWjUheP56NJiRvdyqILa4jfosXj4rVpscx_YWU97gMzatJ97eJDmeOFvW1OW-OPKwrNgZt9_LUrJoB6Fb5Vgd8m_U2hM7eo9oae8hFad1tnQV4u80urtMY568SlMzoOnJPxmccN9_wU/091d67f6',
    ),
    tune('recorder'),
  )
})

const MEGABYTE = 1024 * 1024

// A link with these compressed bytes in the place of a score's, and a check
// that fits them.
function linkWithBytes(bytes: Uint8Array): string {
  const held = `tune/${Buffer.from(bytes).toString('base64url')}`
  return `#/shared/1/${held}/${hashOf(held).toString(16).padStart(8, '0')}`
}

function linkWith(text: string): string {
  return linkWithBytes(deflateSync(strToU8(text)))
}

function refusal(message: string) {
  return (error: unknown) => {
    assert.ok(error instanceof ScoreLinkError)
    assert.equal(error.message, message)
    return true
  }
}

const CUT_SHORT = refusal(
  'The link is cut short, so part of the score is missing. Ask for the ' +
    'whole link, or for the score as a file.',
)
const CHANGED = refusal(
  'The link was changed on its way, so its score can’t be read. Ask for it ' +
    'again, or for the score as a file.',
)
const NEWER = refusal(
  'The link was made by a newer Gakufu than this one. Reload the page to get ' +
    'the newest, then open the link again.',
)

test('a link cut short anywhere after its version says so', () => {
  const link = scoreToLink(tune('piano'))
  for (let end = '#/shared/1'.length; end < link.length; end += 1) {
    assert.throws(() => scoreFromLink(link.slice(0, end)), CUT_SHORT)
  }
})

test('a link with any one character changed says so', () => {
  const link = scoreToLink(tune('piano'))
  for (let at = '#/shared/1/tune/'.length; at < link.length; at += 1) {
    if (link[at] === '/') continue
    const other = link[at] === 'a' ? 'b' : 'a'
    assert.throws(
      () => scoreFromLink(link.slice(0, at) + other + link.slice(at + 1)),
      CHANGED,
    )
  }
})

test('a link from a newer Gakufu says so, by its own version or its score’s', () => {
  const link = scoreToLink(odeToJoy())
  assert.throws(() => scoreFromLink(link.replace('/1/', '/2/')), NEWER)
  assert.throws(() => scoreFromLink('#/shared/12/of-another-shape'), NEWER)
  const score = { ...odeToJoy(), schemaVersion: 2 }
  assert.throws(
    () => scoreFromLink(linkWith(JSON.stringify({ format: 'gakufu', score }))),
    NEWER,
  )
})

test('what is in a link is checked as a file is', () => {
  const broken = { ...odeToJoy(), parts: [] }
  for (const text of [
    '',
    'nonsense',
    '{"format":"other","score":{}}',
    JSON.stringify({ format: 'gakufu', score: broken }),
  ]) {
    assert.throws(() => scoreFromLink(linkWith(text)), CHANGED)
  }
})

test('a score is not opened under an id that could not be an address', () => {
  const [data = ''] = scoreToLink(tune('piano')).split('/').slice(4)
  const held = `%ED%A0%80/${data}`
  const check = hashOf(held).toString(16).padStart(8, '0')
  assert.throws(() => scoreFromLink(`#/shared/1/${held}/${check}`), CHANGED)
})

test('a small link that would expand past the largest file is stopped there', () => {
  // 21 MiB, where the most that is opened is 20.
  assert.throws(() => scoreFromLink(linkWith(' '.repeat(21 * MEGABYTE))), {
    message: 'The score in the link is too large to open.',
  })
  // The second half of these 64 MiB is missing, which is only noticed by
  // reading that far.
  const link = linkWithBytes(
    deflateSync(strToU8(' '.repeat(64 * MEGABYTE))).slice(0, 32_000),
  )
  assert.ok(link.length < 45_000)
  assert.throws(() => scoreFromLink(link), {
    message: 'The score in the link is too large to open.',
  })
})
