import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { NoSheetError, sheetIn } from '../src/page.ts'

const PATH = '/tab/the-tea-towels/kettle-cups-chords-1000001'

// What a browser gives as the `data-content` of the made-up page.
async function dataOfPage(): Promise<string> {
  const html = await readFile(new URL('tab-page.html', import.meta.url), 'utf8')
  const [, written = ''] = /data-content='([^']*)'/.exec(html) ?? []
  return written.replaceAll('&amp;', '&')
}

function pageWith(tab: object, view: object): string {
  return JSON.stringify({
    store: { page: { data: { tab, tab_view: view } } },
  })
}

function refusalOf(data: string | undefined, path = PATH): string {
  try {
    sheetIn(data, path)
  } catch (error) {
    if (error instanceof NoSheetError) return error.message
    throw error
  }
  return 'none'
}

test('a tab’s page gives its text, its facts, and the first shape of each chord with the lowest string first', async () => {
  assert.deepEqual(sheetIn(await dataOfPage(), PATH), {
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
  })
})

test('facts of another kind than expected are passed over', () => {
  const odd = pageWith(
    { song_name: 7, tonality_name: 'Em', tab_access_type: 'public' },
    {
      wiki_tab: { content: 'G' },
      meta: { capo: 'none', tonality: '', tuning: 'Standard' },
      applicature: { G: null, C: [{ frets: 'x32010' }] },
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
  })
})

test('a page with no sheet says so', () => {
  const none =
    'There is no tab in text on this page. Open the page of a tab or of a ' +
    'song’s chords, then try again.'
  assert.equal(refusalOf(undefined), none)
  assert.equal(refusalOf('not JSON'), none)
  assert.equal(refusalOf('{"store":null}'), none)
  assert.equal(refusalOf(pageWith({}, { wiki_tab: { content: ' ' } })), none)
})

test('a tab the site keeps for those who pay or sign in is left alone, even with a text beside it', () => {
  const view = { wiki_tab: { content: 'G' } }
  const kept =
    'The site keeps this tab for those who pay or sign in, so Gakufu takes ' +
    'nothing from it. Open one of the song’s free tabs instead.'
  assert.equal(refusalOf(pageWith({ type: 'Official' }, view)), kept)
  assert.equal(refusalOf(pageWith({ type: 'Pro' }, view)), kept)
  assert.equal(refusalOf(pageWith({ tab_access_type: 'private' }, view)), kept)
})

test('a page that does not say its tab is free is left alone, though it has the text', () => {
  const view = { wiki_tab: { content: 'G' } }
  const unsaid =
    'This page doesn’t say whether its tab is free, so Gakufu takes nothing ' +
    'from it. If it is, copy the tab’s text and paste it in Gakufu.'
  assert.equal(refusalOf(pageWith({}, view)), unsaid)
  assert.equal(refusalOf(pageWith({ tab_access_type: 1 }, view)), unsaid)
  assert.equal(
    refusalOf(
      JSON.stringify({ store: { page: { data: { tab_view: view } } } }),
    ),
    unsaid,
  )
})

test('a page that went on to another tab without loading it asks to be reloaded', async () => {
  assert.equal(
    refusalOf(await dataOfPage(), '/tab/the-tea-towels/another-tabs-1000002'),
    'The page has changed since it was loaded. Reload it, then try again.',
  )
})
