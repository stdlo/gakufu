import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { NoSheetError, sheetIn } from '../src/page.ts'

const PATH = '/tab/the-tea-towels/kettle-cups-chords-1000001'

// What the made-up page has in `UGAPP`.
async function appOfPage(): Promise<unknown> {
  const html = await readFile(new URL('tab-page.html', import.meta.url), 'utf8')
  const [, written = ''] = /data-content='([^']*)'/.exec(html) ?? []
  return JSON.parse(written.replaceAll('&amp;', '&'))
}

function pageWith(tab: object, view: object): object {
  return { store: { page: { data: { tab, tab_view: view } } } }
}

function refusalOf(app: unknown, path = PATH): string {
  try {
    sheetIn(app, path)
  } catch (error) {
    if (error instanceof NoSheetError) return error.message
    throw error
  }
  return 'none'
}

test('a tab’s page gives its text, its facts, its strum patterns, and the first shape of each chord with the lowest string first', async () => {
  assert.deepEqual(sheetIn(await appOfPage(), PATH), {
    text: [
      '[Intro]',
      'e|-0-----------3---|',
      'B|-----1-----------|',
      'G|---------0-------|',
      'D|-----------------|',
      'A|-----------------|',
      'E|-----------------|',
      '',
      '[Verse 1]',
      'G          Em',
      'Kettle on the morning stove',
      'C          D',
      'Sing until the cups are warm',
      '',
    ].join('\n'),
    title: 'Kettle & Cups',
    artist: 'The Tea Towels',
    capo: 2,
    tuning: 'E A D G B E',
    key: 'A',
    shapes: [
      { name: 'G', frets: [3, 2, 0, 0, 3, 3] },
      { name: 'Em', frets: [0, 2, 2, 0, 0, 0] },
      { name: 'C', frets: [null, 3, 2, 0, 1, 0] },
      { name: 'D', frets: [null, null, 0, 2, 3, 2] },
    ],
    strums: [
      {
        part: 'Verse',
        tempo: 92,
        division: 8,
        triplets: false,
        codes: [1, 202, 1, 101, 202, 101, 1, 101],
      },
      {
        part: '',
        tempo: 0,
        division: 16,
        triplets: true,
        codes: [3, 201, 103],
      },
    ],
  })
})

test('a page that has only the text of a free tab gives it, with everything else empty', () => {
  const bare = pageWith(
    { tab_access_type: 'public' },
    { wiki_tab: { content: '[ch]G[/ch]\nLa' } },
  )
  assert.deepEqual(sheetIn(bare, PATH), {
    text: 'G\nLa',
    title: '',
    artist: '',
    capo: 0,
    tuning: '',
    key: '',
    shapes: [],
    strums: [],
  })
})

test('facts of another kind than expected are passed over, and strum patterns sent as none', () => {
  const odd = pageWith(
    { song_name: 7, tonality_name: 'Em', tab_access_type: 'public' },
    {
      wiki_tab: { content: 'G' },
      meta: { capo: 'none', tonality: '', tuning: 'Standard' },
      applicature: { G: null, C: [{ frets: 'x32010' }] },
      strummings: [null, { part: 'Verse', measures: [{ measure: 'down' }] }],
    },
  )
  assert.deepEqual(sheetIn(odd, PATH), {
    text: 'G',
    title: '',
    artist: '',
    capo: 0,
    tuning: '',
    key: 'Em',
    shapes: [],
    strums: [null, null],
  })
})

test('a page with no sheet says so', () => {
  const none = 'No tab in text here. Open a tab’s page, then try again.'
  assert.equal(refusalOf(pageWith({}, {})), none)
  assert.equal(refusalOf(pageWith({}, { wiki_tab: { content: ' ' } })), none)
})

test('a page whose data is not where the site keeps it is not taken for one with no tab', () => {
  const unread = 'This page couldn’t be read. Paste the tab’s text in Gakufu.'
  assert.equal(refusalOf(undefined), unread)
  assert.equal(refusalOf({ store: null }), unread)
})

test('a tab the site keeps for those who pay or sign in is left alone, even with a text beside it', () => {
  const view = { wiki_tab: { content: 'G' } }
  const kept = 'For those who pay or sign in: nothing taken. Open a free tab.'
  assert.equal(refusalOf(pageWith({ type: 'Official' }, view)), kept)
  assert.equal(refusalOf(pageWith({ type: 'Pro' }, view)), kept)
  assert.equal(refusalOf(pageWith({ tab_access_type: 'private' }, view)), kept)
})

test('a page that does not say its tab is free is left alone, though it has the text', () => {
  const view = { wiki_tab: { content: 'G' } }
  const unsaid = 'Not known to be free, so nothing is taken. Paste its text.'
  assert.equal(refusalOf(pageWith({}, view)), unsaid)
  assert.equal(refusalOf(pageWith({ tab_access_type: 1 }, view)), unsaid)
  assert.equal(
    refusalOf({ store: { page: { data: { tab_view: view } } } }),
    unsaid,
  )
})

test('a page that went on to another tab without loading it asks to be reloaded', async () => {
  assert.equal(
    refusalOf(await appOfPage(), '/tab/the-tea-towels/another-tabs-1000002'),
    'The page has changed. Reload it, then try again.',
  )
})
