import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Score } from '@gakufu/core'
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

// A fresh browser profile, so each test starts with an empty library.
async function openApp(): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(server.resolvedUrls?.local[0] ?? '')
  await page.getByRole('heading', { name: 'Gakufu' }).waitFor()
  return { page, errors }
}

async function newRecorderScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New score' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('recorder')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.locator('.systems svg').first().waitFor()
}

// The score as the library has it saved, read from the browser's own
// storage once the editor's autosave has run.
async function savedScore(page: Page, title: string): Promise<Score> {
  await page.waitForTimeout(700)
  return page.evaluate(
    (wanted) =>
      new Promise<Score>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const all = request.result
            .transaction('scores')
            .objectStore('scores')
            .getAll()
          all.onsuccess = () => {
            const found = all.result.find((stored) => stored.title === wanted)
            if (found) resolve(found.score)
            else reject(new Error(`No saved score is titled ${wanted}`))
          }
        }
      }),
    title,
  )
}

function firstVoice(score: Score, measure: number) {
  return score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events
}

test('a melody typed on the keyboard is drawn and saved', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed')
  await page.keyboard.press('n')
  for (const key of ['g', 'a', '6', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Control+z')
  assert.equal(await page.locator('.overlay .cursor').count(), 1)

  const score = await savedScore(page, 'Typed')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) => [
      event.notes.map((note) => `${note.step}${note.octave}`).join(),
      event.duration.base,
    ]),
    [
      ['G4', 'quarter'],
      ['A4', 'quarter'],
      ['B4', 'half'],
    ],
  )
  assert.deepEqual(errors, [])
})

test('lyrics typed under a melody move from note to note', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Sung')
  await page.keyboard.press('n')
  for (const key of ['g', 'a', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('l')
  await page.keyboard.type('Glo-ri a')
  await page.keyboard.press('Enter')

  const score = await savedScore(page, 'Sung')
  assert.deepEqual(
    firstVoice(score, 0)?.map((event) => event.lyrics),
    [
      [{ verse: 1, text: 'Glo', hyphenAfter: true }],
      [{ verse: 1, text: 'ri' }],
      [{ verse: 1, text: 'a' }],
      undefined,
    ],
  )
  assert.deepEqual(errors, [])
})

test('a command run from the palette transposes the score', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Moved')
  await page.keyboard.press('n')
  await page.keyboard.press('c')
  await page.keyboard.press('Control+k')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('transpose up 2')
  await page.keyboard.press('Enter')

  const score = await savedScore(page, 'Moved')
  assert.deepEqual(score.measures[0]?.key, { fifths: 2, mode: 'major' })
  assert.deepEqual(firstVoice(score, 0)?.[0]?.notes, [
    { step: 'D', alter: 0, octave: 5 },
  ])
  assert.deepEqual(errors, [])
})

test('an imported file opens with a report of what the import left out', async () => {
  const { page, errors } = await openApp()
  const file = fileURLToPath(
    new URL(
      '../../../../fixtures/musicxml/auld-lang-syne.mxl',
      import.meta.url,
    ),
  )
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await page.getByLabel('Import report').waitFor()
  assert.equal(
    await page.locator('.score-title').textContent(),
    'Auld Lang Syne',
  )
  assert.deepEqual(errors, [])
})
