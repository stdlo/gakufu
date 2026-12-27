import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'

let server: ViteDevServer
let browser: Browser

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'warn',
  })
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  })
})

after(async () => {
  await browser?.close()
  await server?.close()
})

async function openPanel(selection: string): Promise<Page> {
  const page = await browser.newPage()
  await page.goto(`${server.resolvedUrls?.local[0]}test/browser/chords.html`)
  await select(page, selection)
  return page
}

async function select(page: Page, selection: string): Promise<void> {
  await page.getByLabel('Selection').selectOption(selection)
}

function title(page: Page): Promise<string> {
  return page.getByRole('heading', { level: 2 }).innerText()
}

test('pressing a voicing plays it, and only its button inserts it', async () => {
  const page = await openPanel('C E G')
  const frets = 'C, frets x 3 2 0 1 0'
  await page.getByRole('button', { name: `Play ${frets}` }).click()
  const played = await page.evaluate(() => window.chordPanel)
  assert.equal(played.inserted.length, 0)
  assert.equal(played.played[0]?.instrument, 'guitar')
  assert.deepEqual(played.played[0]?.notes[0], {
    step: 'C',
    alter: 0,
    octave: 3,
    string: 5,
    fret: 3,
  })

  await page.getByRole('button', { name: 'Insert C, 1st inversion' }).click()
  const { inserted } = await page.evaluate(() => window.chordPanel)
  assert.deepEqual(inserted, [
    {
      instrument: 'piano',
      notes: [
        { step: 'E', alter: 0, octave: 4 },
        { step: 'G', alter: 0, octave: 4 },
        { step: 'C', alter: 0, octave: 5 },
      ],
    },
  ])
  await page.close()
})

test('a button in the panel keeps Space from the editor around it', async () => {
  const page = await openPanel('C E G')
  await page.evaluate(() =>
    window.addEventListener('keydown', (event) => event.preventDefault()),
  )
  await page.getByRole('button', { name: /^Play C, Root/ }).focus()
  await page.keyboard.press('Space')
  const { played } = await page.evaluate(() => window.chordPanel)
  assert.equal(played.length, 1)
  await page.close()
})

test('a chord typed in is shown until the selection changes', async () => {
  const page = await openPanel('Nothing')
  const search = page.getByLabel('Look up a chord')
  await search.fill('Bbmaj7/D')
  assert.equal(await title(page), 'Bbmaj7/D')
  await search.fill('Hello')
  await page.getByText('“Hello” is not a chord Gakufu knows.').waitFor()
  await select(page, 'F#m7')
  assert.equal(await title(page), 'F#m7')
  assert.equal(await search.inputValue(), '')
  await page.close()
})

test('any name that fits the notes can be picked', async () => {
  const page = await openPanel('C E G A')
  assert.equal(await title(page), 'C6')
  await page.getByRole('button', { name: 'Am7/C', exact: true }).click()
  assert.equal(await title(page), 'Am7/C')
  await page.close()
})

test('transposing changes what is shown and calls nothing', async () => {
  const page = await openPanel('C E G')
  await page.getByRole('button', { name: 'Up a semitone' }).click()
  assert.equal(await title(page), 'Db')
  await page.getByRole('button', { name: 'Transposed +1, reset to 0' }).click()
  assert.equal(await title(page), 'C')
  const { played, inserted } = await page.evaluate(() => window.chordPanel)
  assert.deepEqual([played, inserted], [[], []])
  await page.close()
})

test('a recorder note too low is marked and shown an octave up', async () => {
  const page = await openPanel('A4')
  const recorder = page.getByRole('region', { name: 'Recorder' })
  await recorder.getByText('A4 is too low').waitFor()
  await recorder.getByText('A5', { exact: true }).waitFor()
  assert.equal(await recorder.getByRole('img').count(), 1)
  await page.close()
})

test('notes with no name still show on the piano and the recorder', async () => {
  const page = await openPanel('C D E F')
  await page.getByRole('button', { name: 'Play C D E F' }).waitFor()
  await page.getByText('No chord name fits these notes').waitFor()
  assert.equal(await page.locator('.recorder-fingering').count(), 4)
  await page.close()
})

test('each instrument can be hidden and shown again', async () => {
  const page = await openPanel('C E G')
  const toggle = page.getByRole('button', { name: 'Piano', exact: true })
  const piano = page.getByRole('region', { name: 'Piano' })
  await toggle.click()
  assert.equal(await piano.count(), 0)
  await toggle.click()
  assert.equal(await piano.count(), 1)
  await page.close()
})
