import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateSync, strToU8 } from 'fflate'
import {
  setCompared,
  guitarStudy,
  isSharedLink,
  LinkError,
  newScore,
  odeToJoy,
  scoreToFile,
  passAsRight,
  setClef,
  toggleOctaveLine,
  unsureOfTakes,
  writeTake,
  type Event,
  type Instrument,
  type MeasureMeta,
  type Part,
  type Score,
} from '../src/index.ts'
import { hashOf } from '../src/hash.ts'
import { scoreFromLink, scoreToLink } from '../src/link.ts'
import { accompaniment } from './accompaniment.ts'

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
    schemaVersion: 8,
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
  grace: {
    pitches: [
      { step: 'B', alter: -1, octave: 3 },
      { step: 'D', alter: 1, octave: 4 },
    ],
    slashed: true,
    slurred: true,
  },
  ornament: { kind: 'trill', alter: -1, line: true },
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
    importedSound: {
      font: '4b2-9zk1f',
      fontName: 'Test tones',
      bank: 0,
      program: 24,
      name: 'Pluck',
    },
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

const PAGE = 'https://example.com/gakufu/'

// The part of a score's link that holds it.
function fragmentOf(score: Score): string {
  return scoreToLink(score, PAGE).slice(PAGE.length)
}

test('a score comes out of its link as it went in, with every mark, for each instrument', () => {
  for (const score of [PIANO, GUITAR, RECORDER, odeToJoy(), guitarStudy()]) {
    assert.deepEqual(scoreFromLink(fragmentOf(score)), score)
  }
})

test('a staff comes out of a link with its octave lines and its clef changes', () => {
  const upper = { part: 0, staff: 0 }
  const lined = toggleOctaveLine(
    odeToJoy(),
    upper,
    { from: { measure: 0, tick: 0 }, to: { measure: 1, tick: 0 } },
    '8va',
  )
  const score = setClef(lined, { ...upper, measure: 2 }, 'bass', 13440)
  assert.deepEqual(scoreFromLink(fragmentOf(score)), score)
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
  assert.deepEqual(scoreFromLink(fragmentOf(score)), score)
})

test('a link leaves out what a take or an import was unsure of and the places on scanned pages', () => {
  const take = {
    notes: [{ midi: 60, start: 0, end: 1, isUnsure: true }],
    tempo: 120,
    grid: 'eighth' as const,
  }
  const first = { part: 0, staff: 0, measure: 0, voice: 0 }
  const heard = writeTake(odeToJoy(), take, first)
  assert.equal(unsureOfTakes(heard).length, 1)
  const passed = passAsRight(heard, [
    { at: { part: 0, staff: 0, measure: 1 }, finding: 'short 3 of 4' },
  ])
  const read = {
    ...passed,
    measures: heard.measures.map((meta, recognized) => ({
      ...meta,
      recognized,
    })),
  }
  const compared = setCompared(read, [2], true)
  const opened = scoreFromLink(fragmentOf(compared))
  assert.deepEqual(unsureOfTakes(opened), [])
  const measures = opened.parts[0]?.staves[0]?.measures ?? []
  assert.deepEqual(
    measures.filter(({ unsureFrom, passed }) => unsureFrom || passed),
    [],
  )
  assert.deepEqual(opened.measures, odeToJoy().measures)
  assert.deepEqual(
    opened.parts[0]?.staves[0]?.measures[0]?.voices,
    heard.parts[0]?.staves[0]?.measures[0]?.voices,
  )
})

test('a link is a fragment of characters that no chat or address changes', () => {
  for (const score of [PIANO, GUITAR, RECORDER]) {
    assert.match(
      fragmentOf(score),
      /^#\/shared\/1\/every-mark\/[\w-]+\/[\da-f]{8}$/,
    )
  }
  assert.equal(isSharedLink(fragmentOf(PIANO)), true)
  assert.equal(isSharedLink('#/score/every-mark'), false)
  assert.equal(isSharedLink('#/'), false)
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
    assert.ok(error instanceof LinkError)
    assert.equal(error.message, message)
    return true
  }
}

const CUT_SHORT = refusal(
  'The link is cut short. Ask for the whole link, or a file.',
)
const CHANGED = refusal(
  'The link was changed on its way. Ask for it again, or a file.',
)
const NEWER = refusal(
  'The link is from a newer Gakufu. Reload, then open it again.',
)

test('a link cut short anywhere after its version says so', () => {
  const link = fragmentOf(tune('piano'))
  for (let end = '#/shared/1'.length; end < link.length; end += 1) {
    assert.throws(() => scoreFromLink(link.slice(0, end)), CUT_SHORT)
  }
})

test('a link with any one character changed says so', () => {
  const link = fragmentOf(tune('piano'))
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
  const link = fragmentOf(odeToJoy())
  assert.throws(() => scoreFromLink(link.replace('/1/', '/3/')), NEWER)
  assert.throws(() => scoreFromLink('#/shared/12/of-another-shape'), NEWER)
  const score = { ...odeToJoy(), schemaVersion: 9 }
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
  const [data = ''] = fragmentOf(tune('piano')).split('/').slice(4)
  const held = `%ED%A0%80/${data}`
  const check = hashOf(held).toString(16).padStart(8, '0')
  assert.throws(() => scoreFromLink(`#/shared/1/${held}/${check}`), CHANGED)
})

const HOLDS_TOO_MUCH = refusal(
  'The link holds more than a score. Ask for the score as a file.',
)

test('a small link that would expand past the most a link holds is stopped there', () => {
  assert.throws(
    () => scoreFromLink(linkWith(' '.repeat(2_000_001))),
    HOLDS_TOO_MUCH,
  )
  // Read to its end, this many is no score, and is refused as that.
  assert.throws(() => scoreFromLink(linkWith(' '.repeat(2_000_000))), CHANGED)
  // The second half of these 20 million is missing, which is only noticed by
  // reading that far.
  const half = deflateSync(strToU8(' '.repeat(20_000_000))).slice(0, 10_000)
  assert.throws(() => scoreFromLink(linkWithBytes(half)), HOLDS_TOO_MUCH)
})

test('a link longer than any that is made is refused by its length alone', () => {
  // Its check is wrong too, which would be told as a change on its way.
  const link = `#/shared/1/tune/${'A'.repeat(32_000)}/00000000`
  assert.throws(() => scoreFromLink(link), HOLDS_TOO_MUCH)
})

test('no link is made that would not open: of a score too long, or too large when it is expanded', () => {
  // Notes with no pattern to them, which hardly compress.
  let seed = 1
  const random = (most: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % most
  }
  const long = structuredClone(accompaniment())
  const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
  for (const { measures } of long.parts[0]?.staves ?? []) {
    for (const measure of measures) {
      measure.voices = [
        {
          events: Array.from({ length: 100 }, () => ({
            duration: { base: '64th', dots: 0 },
            notes: Array.from({ length: 4 }, () => ({
              step: steps[random(7)] ?? 'C',
              alter: 0,
              octave: random(10),
            })),
          })),
        },
      ]
    }
  }
  assert.throws(() => scoreToLink(long, PAGE), {
    message:
      'Too long for a link: 81,852 characters, and 32,000 is the most. Save a copy and send the file.',
  })
  // Measures that are all alike, whose link would be short.
  const alike = newScore({
    id: 'alike',
    title: 'Alike',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 9000,
  })
  assert.ok(scoreToFile(alike).length > 2_000_000)
  assert.throws(() => scoreToLink(alike, PAGE), {
    message: 'Too long for a link. Save a copy and send the file.',
  })
})

test('a score whose id has other characters than a link does still makes a link that opens', () => {
  for (const [id, opened] of [
    ['a.b/c d', 'a-b-c-d'],
    ['é', '-'],
    ['', '-'],
  ] as const) {
    assert.equal(scoreFromLink(fragmentOf({ ...odeToJoy(), id })).id, opened)
  }
})

// The fragment a browser has after a chat or a mail program did this.
function received(text: string): string {
  return new URL(PAGE + text).hash
}

const SENT = fragmentOf(tune('piano'))
const every76 = (between: string) => SENT.replaceAll(/.{76}/g, `$&${between}`)

for (const [what, text] of [
  ...['.', ',', ')', '>', '"', '!', '?', ';', ':', ']', '*', '_', '’', '/'].map(
    (sign) => [`${sign} after it`, SENT + sign],
  ),
  ['%20 after it', `${SENT}%20`],
  ['a space with no width after it', `${SENT}\u200b`],
  ['a space every 76 characters', every76(' ')],
  ['a line break every 76 characters', every76('\r\n')],
  ['a soft line break of a mail every 76 characters', every76('=\r\n')],
  ['its dashes encoded', SENT.replaceAll('-', '%2D')],
  ['its low lines encoded', SENT.replaceAll('_', '%5f')],
  ['its slashes encoded', `#${SENT.slice(1).replaceAll('/', '%2F')}`],
  ['a tracker added as a query', `${SENT}?utm_source=chat`],
  ['a tracker added to a query', `${SENT}&fbclid=IwAR0-x_1`],
  ['the signs of italics round it', `${SENT}_*`],
] as const) {
  test(`a link opens with ${what}`, () => {
    const fragment = received(text)
    assert.equal(isSharedLink(fragment), true)
    assert.deepEqual(scoreFromLink(fragment), tune('piano'))
  })
}

test('a link with more after its check than a chat puts there is refused', () => {
  assert.throws(() => scoreFromLink(`${SENT}/x`), CHANGED)
  assert.throws(() => scoreFromLink(`${SENT}0`), CHANGED)
})
