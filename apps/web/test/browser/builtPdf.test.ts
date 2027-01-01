// A PDF read through in the built app, which takes minutes: the one test
// that does.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { savedScore } from './savedScore.ts'
import {
  TIME_TO_READ,
  address,
  asked,
  askedOfReader,
  cancelReading,
  chooseMinuet,
  openControlled,
  pressRead,
  readingBegun,
  site,
  workersEnded,
} from './builtSite.ts'

// One test reads the page through, since nothing else here takes as long:
// what a reader that can't be fetched says is seen on its way.
test(
  'a PDF is read in the page once “Read the notes” is pressed, and again after a part of the reader couldn’t be fetched, which is said, in a browser that can’t switch stacks in WebAssembly, with nothing fetched for it before, nothing asked of another origin, and nothing sent',
  TIME_TO_READ,
  async () => {
    asked.length = 0
    site.isWithoutSwitching = true
    const page = await openControlled()
    const elsewhere: string[] = []
    const sent: string[] = []
    await page.context().route('**', (route) => {
      const request = route.request()
      if (request.url().startsWith(address)) {
        if (request.method() !== 'GET') sent.push(request.url())
        return route.continue()
      }
      elsewhere.push(request.url())
      return route.abort()
    })
    await chooseMinuet(page)
    await page.getByText('Downloads 200 MB, once.').waitFor()
    assert.deepEqual(askedOfReader(), [])

    site.refused = 'reader/homr-1.0.0/numbers_v1.zip'
    await pressRead(page)
    await page
      .getByRole('alert')
      .getByText('The reader didn’t load. Check the network, then read again.')
      .waitFor({ timeout: 300_000 })
    await workersEnded(page)
    site.refused = undefined

    await pressRead(page)
    await page.locator('.systems svg').first().waitFor({ timeout: 600_000 })
    site.isWithoutSwitching = false
    // Its title and its composer are the words the PDF holds over the music.
    const score = await savedScore(page, 'Minuet in A minor')
    assert.equal(score.composer, 'Johann Sebastian Bach')
    assert.deepEqual(
      score.parts.map((part) => part.instrument),
      ['piano'],
    )
    assert.equal(score.measures.length, 30)
    const heads = score.parts
      .flatMap((part) => part.staves)
      .flatMap((staff) => staff.measures)
      .flatMap((measure) => measure.voices)
      .flatMap((voice) => voice.events)
      .reduce((sum, event) => sum + event.notes.length, 0)
    assert.equal(heads, 173)
    // The page it was read from is beside it, with a box for each measure.
    await page.getByRole('img', { name: 'Original page 1' }).waitFor()
    assert.equal(await page.locator('.source-page > div').count(), 30)
    // Tinted are the two that don't add up, the halves of the measure a
    // repeat sign divides, and the pickup, which may be a measure misread as
    // short. The last measure makes a whole one with it.
    assert.equal(await page.locator('.source-page > .unsure').count(), 3)
    assert.deepEqual(elsewhere, [])
    assert.deepEqual(sent, [])

    // What it fetched is kept: a second reading begins with no network.
    // The watching ends first: while its requests are watched, a browser
    // doesn't open the app with no network.
    await page.context().unrouteAll()
    await page.context().setOffline(true)
    await page.goto(address)
    await chooseMinuet(page)
    await pressRead(page)
    await readingBegun(page)
    await cancelReading(page)
    await page.context().close()
  },
)
