// On a phone: writing and selecting with taps, the menus, and what they save.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator, Page } from 'playwright'
import { newContext } from './app.ts'
import { savedScore } from './savedScore.ts'
import {
  assertUsable,
  newScore,
  notehead,
  openApp,
  openSample,
  change,
  chooseOnCircle,
  closeCircle,
  modeNow,
  press,
  type Point,
  scales,
  selectedCount,
  stepWith,
  stored,
  swipe,
  swipeToRest,
  tapWith,
  UPRIGHT,
} from './phonePage.ts'
import { answer, unfold } from './editorPage.ts'

// Where the selection is laid over the music, which a zoom does not move.
function selectionPlaces(page: Page): Promise<(string | null)[]> {
  return page
    .locator('.overlay .selected')
    .evaluateAll((marks) => marks.map((mark) => mark.getAttribute('style')))
}

for (const [width, height] of UPRIGHT) {
  test(`a new score opens at the piano, and a note is written and changed with taps alone, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await newScore(page, 'Tapped')
    await press(page, 'C5', 'E5')
    await press(page, 'Length: half note', 'G5')
    assert.deepEqual(await stored(page, 'Tapped'), [
      'C5 quarter',
      'E5 quarter',
      'G5 half',
    ])

    await press(page, 'Done')
    const second = await notehead(page, 1)
    await page.touchscreen.tap(second.x, second.y)
    await press(page, 'Change')
    await chooseOnCircle(page, 'Higher')
    const first = await notehead(page, 0)
    await page.touchscreen.tap(first.x, first.y)
    await change(page, 'Octave down')
    await chooseOnCircle(page, 'Lower')
    const third = await notehead(page, 2)
    await page.touchscreen.tap(third.x, third.y)
    await chooseOnCircle(page, 'Delete')
    assert.deepEqual(await stored(page, 'Tapped'), [
      'B3 quarter',
      'F5 quarter',
      'rest half',
    ])

    await stepWith(page, 'Undo', 'Redo')
    assert.equal((await stored(page, 'Tapped'))[2], 'rest half')
    assert.deepEqual(errors, [])
  })
}

test('with Chord on, taps on the keys stack onto the selected note, in whatever order the two are tapped', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Stacked')
  await press(page, 'C5', 'Chord', 'E5', 'G5')
  assert.deepEqual(await stored(page, 'Stacked'), [
    'C5 E5 G5 quarter',
    'rest quarter',
    'rest half',
  ])
  // On to the next beat, with Chord still on.
  await press(page, 'Next note', 'E4', 'A4')
  const first = await notehead(page, 0)
  await page.touchscreen.tap(first.x, first.y)
  await press(page, 'C6')
  assert.deepEqual(await stored(page, 'Stacked'), [
    'C5 E5 G5 C6 quarter',
    'E4 A4 quarter',
    'rest half',
  ])
  assert.deepEqual(errors, [])
})

test('with Chord on in a written score, a tap on the staff goes to a note, and the keys add to it and replace none', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Piano keys')
  await press(page, 'Chord', 'G4')
  // The first chord has two of the heads now. Over the staff at the third
  // note is no head.
  const third = await notehead(page, 3)
  await page.touchscreen.tap(third.x, third.y - 40)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 G4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  // The bar with the plus stands at the chord the next note goes into.
  const plus = await page.locator('.cursor.stacking').boundingBox()
  assert.ok(plus && Math.abs(plus.x - third.x) < 20)
  await press(page, 'A4', 'C5')
  assert.equal((await stored(page, 'Ode to Joy'))[2], 'F4 A4 C5 quarter')
  assert.deepEqual(errors, [])
})

test(
  'while writing, a tap on the staff and a scroll write nothing, and the tap says where the next key writes',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page, 'Piano keys')
    const [first, third] = [await notehead(page, 0), await notehead(page, 2)]
    // From another note's line, so that writing where the finger comes down
    // would show.
    const from = { x: third.x, y: first.y }
    await swipeToRest(page, { from, to: { x: from.x, y: from.y - 150 } })
    assert.notEqual(
      await page.locator('.sheet').evaluate((sheet) => sheet.scrollTop),
      0,
    )
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'E4 quarter',
      'F4 quarter',
      'G4 quarter',
    ])

    // Under the staff where the third note is, clear of its head.
    await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
    await page.touchscreen.tap(third.x, first.y + 20)
    // Nothing was written, so there is nothing to undo.
    assert.equal(await page.getByRole('button', { name: 'Undo' }).count(), 0)
    await press(page, 'A4')
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'E4 quarter',
      'A4 quarter',
      'G4 quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

test(
  'a tap selects a note, a double tap its measure, and a finger drawn sideways a run',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    const second = await notehead(page, 1)
    const fourth = await notehead(page, 3)
    // A score opens with its first note selected.
    const opened = await selectionPlaces(page)
    await page.touchscreen.tap(fourth.x, fourth.y)
    assert.equal(await selectedCount(page), 1)
    assert.notDeepEqual(await selectionPlaces(page), opened)
    // Nothing is asked of the page between the two, which have to be close
    // together in time.
    await page.touchscreen.tap(second.x, second.y)
    await page.touchscreen.tap(second.x, second.y)
    assert.equal(await selectedCount(page), 4)
    await swipe(page, { from: second, to: fourth })
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test(
  'a run drawn with a finger while viewing is played from its start or changed whole',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    const [second, fourth] = [await notehead(page, 1), await notehead(page, 3)]
    await swipeToRest(page, { from: second, to: fourth })
    await page.getByRole('button', { name: 'Change' }).waitFor()
    assert.equal(await selectedCount(page), 3)
    // The browser takes a tap this soon after for one that stops what the
    // finger set going.
    await page.waitForTimeout(400)
    await press(page, 'Change')
    await chooseOnCircle(page, 'Higher')
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'F4 quarter',
      'G4 quarter',
      'A4 quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

test('two quick taps on two heads of one chord pick one and then the other, and do not take the measure', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  // The first four heads are the right hand's, and then come the chord's.
  const [lowest, middle] = [await notehead(page, 4), await notehead(page, 5)]
  await page.touchscreen.tap(lowest.x, lowest.y)
  await page.touchscreen.tap(middle.x, middle.y)
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  await chooseOnCircle(page, 'Higher')
  const { parts } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    parts[0]?.staves[1]?.measures[0]?.voices[0]?.events[0]?.notes.map(
      ({ step, octave }) => `${step}${octave}`,
    ),
    ['C3', 'F3', 'G3'],
  )
  assert.deepEqual(errors, [])
})

test('a second tap on the picked note of a chord takes the chord whole, and a third picks it again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const middle = await notehead(page, 5)
  const picked = page.locator('.overlay .picked')
  for (const count of [1, 0, 1, 0]) {
    // Two quick taps would take the measure.
    await page.waitForTimeout(400)
    await page.touchscreen.tap(middle.x, middle.y)
    assert.equal(await picked.count(), count)
    assert.equal(await selectedCount(page), 1)
  }
  await chooseOnCircle(page, 'Higher')
  const { parts } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    parts[0]?.staves[1]?.measures[0]?.voices[0]?.events[0]?.notes.map(
      ({ step, octave }) => `${step}${octave}`,
    ),
    ['D3', 'F3', 'A3'],
  )
  assert.deepEqual(errors, [])
})

test(
  'two fingers spread make the music larger where they are and select nothing, and the bars and the library stay as large as they are',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    // Spreads two fingers to three times as far apart round a place.
    const spread = ({ x, y }: Point) =>
      swipe(
        page,
        { from: { x: x - 20, y }, to: { x: x - 60, y } },
        { from: { x: x + 20, y }, to: { x: x + 60, y } },
      )
    await spread({ x: 195, y: 300 })
    assert.equal((await scales(page)).page, 1)
    await openSample(page, 'Ode to Joy')
    const third = await notehead(page, 2)
    const opened = await selectionPlaces(page)
    const bar = page.locator('.bar.top')
    const before = await bar.boundingBox()
    await spread(third)
    assert.deepEqual(await scales(page), { page: 1, music: 3 })
    const now = await notehead(page, 2)
    assert.ok(Math.hypot(now.x - third.x, now.y - third.y) < 3)
    assert.deepEqual(await bar.boundingBox(), before)
    assert.deepEqual(await selectionPlaces(page), opened)

    // A tap is on the note that is seen under it.
    await page.touchscreen.tap(now.x, now.y)
    // The mark is drawn anew with the page, so its place is read in one step.
    const drawn = await page.waitForFunction(() => {
      const mark = document.querySelector('.overlay .selected')
      const { x = 0, width = 0 } = mark?.getBoundingClientRect() ?? {}
      return width > 0 && { x, width }
    })
    const selected = await drawn.jsonValue()
    assert.ok(selected && selected.x < now.x)
    assert.ok(selected.x + selected.width > now.x)
    await swipe(
      page,
      { from: { x: 60, y: 300 }, to: { x: 180, y: 300 } },
      { from: { x: 330, y: 300 }, to: { x: 210, y: 300 } },
    )
    assert.deepEqual(await scales(page), { page: 1, music: 1 })
    assert.deepEqual(errors, [])
  },
)

test(
  'two fingers tapped on the music undo and three redo, each saying what, and fingers that slip far, stay, spread, or are not both on the music do neither',
  chromiumOnly('Only Chromium lets a test put several fingers down'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page)
    await chooseOnCircle(page, 'Higher')
    await closeCircle(page)
    const first = async () => (await stored(page, 'Ode to Joy'))[0]
    assert.equal(await first(), 'F4 quarter')
    const two = [
      { x: 150, y: 400 },
      { x: 240, y: 430 },
    ]
    // Each finger slips as far as one that taps does.
    await tapWith(page, two, 8)
    await page.getByText('Undid: Up a step').waitFor()
    assert.equal(await first(), 'E4 quarter')
    await tapWith(page, [...two, { x: 300, y: 250 }], 8)
    await page.getByText('Redid: Up a step').waitFor()
    assert.equal(await first(), 'F4 quarter')

    await tapWith(page, two, 30)
    await tapWith(page, two, 0, 400)
    // One finger is on a button at the top.
    await tapWith(page, [
      { x: 150, y: 400 },
      { x: 359, y: 28 },
    ])
    // Beside what is open over the music they undo nothing under it.
    await chooseOnCircle(page, 'More')
    await tapWith(page, [
      { x: 150, y: 90 },
      { x: 240, y: 110 },
    ])
    await page
      .getByRole('dialog', { name: 'More' })
      .waitFor({ state: 'detached' })
    await swipe(
      page,
      { from: { x: 175, y: 400 }, to: { x: 135, y: 400 } },
      { from: { x: 215, y: 400 }, to: { x: 255, y: 400 } },
    )
    assert.equal(await first(), 'F4 quarter')
    assert.equal(await page.getByText('Undid: Up a step').count(), 0)
    assert.deepEqual(errors, [])
  },
)

test(
  'music that was made larger is read on from line to line, and one finger moves it any way',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Study in A minor')
    await press(page, 'Full screen')
    await swipe(
      page,
      { from: { x: 175, y: 250 }, to: { x: 155, y: 250 } },
      { from: { x: 215, y: 250 }, to: { x: 235, y: 250 } },
    )
    assert.equal((await scales(page)).music, 2)
    const sheet = page.locator('.sheet')
    const left = await sheet.evaluate((box) => box.scrollLeft)
    await swipeToRest(page, {
      from: { x: 300, y: 250 },
      to: { x: 220, y: 250 },
    })
    assert.ok((await sheet.evaluate((box) => box.scrollLeft)) > left)

    // The line whose top is at the top of the page.
    const topLine = () =>
      sheet.evaluate((box) => {
        const { top } = box.getBoundingClientRect()
        return [...box.querySelectorAll('.systems .system')].findIndex(
          (line) => Math.abs(line.getBoundingClientRect().top - top) < 2,
        )
      })
    await sheet.evaluate((box) => {
      box.scrollTop = 0
    })
    await page.keyboard.press('PageDown')
    const first = await topLine()
    await page.keyboard.press('PageDown')
    const second = await topLine()
    assert.ok(first >= 0 && second > first, `${first}, then ${second}`)
    assert.deepEqual(errors, [])
  },
)

test('a pen that scrolls the music selects nothing, and one that taps selects', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const { x, y } = await notehead(page, 2)
  const music = page.locator('.music')
  const opened = await selectionPlaces(page)
  const pen = {
    pointerType: 'pen',
    pointerId: 7,
    isPrimary: true,
    clientX: x,
    clientY: y,
  }
  await music.dispatchEvent('pointerdown', { ...pen, buttons: 1 })
  await music.dispatchEvent('pointercancel', pen)
  assert.deepEqual(await selectionPlaces(page), opened)

  await music.dispatchEvent('pointerdown', { ...pen, buttons: 1 })
  await music.dispatchEvent('pointerup', pen)
  await music.dispatchEvent('click', { clientX: x, clientY: y })
  assert.notDeepEqual(await selectionPlaces(page), opened)
  assert.deepEqual(errors, [])
})

test('a menu stays open through a tap that gives its item no focus, as in Safari', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Study in A minor')
  await page.getByRole('menuitem', { name: 'Turn into…' }).tap()
  const item = page.getByRole('menuitem', { name: 'Change to piano' })
  // Safari takes the focus from what had it and gives it to nothing.
  await item.evaluate((button) => {
    button.addEventListener('mousedown', (event) => event.preventDefault())
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await item.tap({ timeout: 2000 })
  await page.getByText('piano · 8 measures').waitFor()

  await press(page, 'More for Ode to Joy')
  await press(page, 'Options')
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.deepEqual(errors, [])
})

test('a saved copy opens again whatever ending the phone gave it, and the picker greys none out', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Ode to Joy')
  await page.getByRole('menuitem', { name: 'Export…' }).tap()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Save a copy' }).tap(),
  ])
  const buffer = await readFile(await download.path())
  await press(page, 'Import')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files' }).tap(),
  ])
  assert.equal(await chooser.element().getAttribute('accept'), null)
  await chooser.setFiles({
    name: 'Ode to Joy.gakufu.json',
    mimeType: 'application/json',
    buffer,
  })
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(errors, [])
})

test("every export in a score's menu saves its file within the tap, and the file outlasts the next two", async () => {
  const { page, errors } = await openApp()
  // Safari may refuse a file saved after the tap, and reads one only once
  // its question is answered.
  await page.evaluate(() => {
    const saved: string[] = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function save() {
      saved.push(`${window.event?.type} ${this.href}`)
      document.body.dataset.saved = saved.join('\n')
      click.call(this)
    }
  })
  for (const [item, name] of [
    ['Save a copy', 'Ode to Joy.gakufu'],
    ['Export MusicXML', 'Ode to Joy.musicxml'],
    ['Export MIDI', 'Ode to Joy.mid'],
  ] as const) {
    await press(page, 'More for Ode to Joy')
    await page.getByRole('menuitem', { name: 'Export…' }).tap()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: item }).tap(),
    ])
    assert.equal(download.suggestedFilename(), name)
  }
  const saved = await page.evaluate(() =>
    Promise.all(
      (document.body.dataset.saved ?? '').split('\n').map(async (line) => {
        const [during, address = ''] = line.split(' ')
        const file = await (await fetch(address)).blob()
        const text = await file.text()
        return { during, type: file.type, starts: text.trimStart().slice(0, 5) }
      }),
    ),
  )
  assert.deepEqual(saved, [
    // Told it is JSON, Safari saves it as a .json.
    { during: 'click', type: 'application/octet-stream', starts: '{"for' },
    { during: 'click', type: 'application/xml', starts: '<?xml' },
    { during: 'click', type: 'audio/midi', starts: 'MThd\0' },
  ])
  // With one more, the oldest is no longer held in memory.
  await press(page, 'More for Ode to Joy')
  await page.getByRole('menuitem', { name: 'Export…' }).tap()
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Save a copy' }).tap(),
  ])
  const held = await page.evaluate(() =>
    Promise.all(
      (document.body.dataset.saved ?? '').split('\n').map((line) =>
        fetch(line.split(' ')[1] ?? '').then(
          () => true,
          () => false,
        ),
      ),
    ),
  )
  assert.deepEqual(held, [false, true, true, true])
  assert.deepEqual(errors, [])
})

test('a link goes to the share sheet within the tap, and the one opened from it is kept and edited with taps', async () => {
  const { page, errors } = await openApp()
  // Stands in for a phone's share sheet, which first is closed without a
  // choice and then sends what it was given.
  await page.evaluate(() => {
    let times = 0
    navigator.canShare = () => true
    navigator.share = async (data) => {
      times += 1
      if (times === 1) throw new DOMException('Closed', 'AbortError')
      document.body.dataset.shared = JSON.stringify({
        during: window.event?.type,
        ...data,
      })
    }
  })
  for (let time = 0; time < 2; time += 1) {
    assert.equal(await page.locator('.row-note').count(), 0)
    await press(page, 'More for Ode to Joy')
    await page.getByRole('menuitem', { name: 'Share a link' }).tap()
  }
  await page.getByText('Link shared: 720 characters.').waitFor()
  const { during, title, url } = JSON.parse(
    (await page.locator('body').getAttribute('data-shared')) ?? '',
  )
  assert.equal(during, 'click')
  assert.equal(title, 'Ode to Joy')

  const context = await newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const phone = await context.newPage()
  phone.on('pageerror', (error) => errors.push(error.message))
  await phone.goto(url)
  await phone.getByText('From a link. Not saved here.').waitFor()
  assert.equal(
    await phone.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await press(phone, 'Keep in my library')
  await phone
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  await change(phone)
  assert.equal(await modeNow(phone), 'normal')
  assert.equal((await savedScore(phone, 'Ode to Joy')).measures.length, 16)
  assert.deepEqual(errors, [])
})

test('Escape closes a menu and Find when nothing has the focus', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Ode to Joy')
  // Safari leaves it so after a tap on a button.
  const loseFocus = () =>
    page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    })
  await loseFocus()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)

  await openSample(page, 'Ode to Joy')
  await change(page, 'Search')
  await loseFocus()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('combobox', { name: 'Find' }).count(), 0)
  // It closes the list and no more: the score is still being edited.
  assert.equal(await modeNow(page), 'normal')
  assert.deepEqual(errors, [])
})

test('Find outlives the keyboard being put away, and closes at a tap outside it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Search')
  const search = page.getByRole('combobox', { name: 'Find' })
  await search.fill('add a measure before')
  await search.blur()
  await page.getByRole('option', { name: 'Add a measure before' }).tap()
  assert.deepEqual(await stored(page, 'Ode to Joy'), ['rest whole'])

  await change(page, 'Search')
  await page.touchscreen.tap(195, 800)
  assert.equal(await page.getByRole('dialog', { name: 'Find' }).count(), 0)
  assert.deepEqual(errors, [])
})

test('Options and Transpose have a button that closes them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const name of ['Options', 'Transpose']) {
    if (name === 'Transpose') await change(page, name)
    else await press(page, name)
    await page.getByRole('heading', { name, exact: true }).waitFor()
    await press(page, 'Close')
    await page
      .getByRole('heading', { name, exact: true })
      .waitFor({ state: 'hidden' })
  }
  assert.deepEqual(errors, [])
})

test('a button turned on looks turned on right after the tap', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page, 'Piano keys')
  const ground = (button: Locator) =>
    button.evaluate((element) => getComputedStyle(element).backgroundColor)
  // As the quarter is, which was not the button tapped last.
  const quarter = page.getByRole('button', { name: 'Length: quarter note' })
  const chord = page.getByRole('button', { name: 'Chord', exact: true })
  assert.notEqual(await ground(chord), await ground(quarter))
  await chord.tap()
  // A slow browser draws it as held down for a moment after the finger is up.
  await page.waitForFunction(() => !document.querySelector('button:active'))
  assert.equal(await ground(chord), await ground(quarter))
  assert.deepEqual(errors, [])
})
test('an option is applied where the browser refuses to store it', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Refused', 'QuotaExceededError')
    }
  })
  await press(page, 'Options')
  await answer(page, 'Light or dark', 'Dark')
  await unfold(page, 'Colour and paper')
  await page.getByRole('radio', { name: 'Teal' }).check()
  assert.deepEqual(
    await page.evaluate(() => ({
      accent: document.documentElement.dataset.accent,
      dark: document.documentElement.hasAttribute('data-dark'),
    })),
    { accent: 'teal', dark: true },
  )
  assert.equal(
    await page.getByRole('radio', { name: 'Dark' }).isChecked(),
    true,
  )
  assert.deepEqual(errors, [])
})

// Each width that is tried.
const PHONES = [390, 360]

for (const width of PHONES) {
  test(`on the library every control is named, large enough, and on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await assertUsable(page, 'The library')
    for (const panels of [
      ...[['New'], ['Import'], ['Options']],
      ['Import', 'Paste a tab'],
    ]) {
      await press(page, ...panels)
      await assertUsable(page, panels.join(', '))
      await press(page, 'Close')
    }
    await press(page, 'More for Ode to Joy')
    await assertUsable(page, 'The menu')
    assert.deepEqual(errors, [])
  })

  test(`in the editor every control is named, large enough, and on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Study in A minor')
    await assertUsable(page, 'Viewing')
    await press(page, 'Guitar')
    await assertUsable(page, 'Fingering')
    await change(page, 'Piano keys')
    await assertUsable(page, 'Writing notes')
    await change(page, 'Transpose')
    await assertUsable(page, 'Transpose')
    await press(page, 'Close')
    await change(page, 'Play in')
    await assertUsable(page, 'Play in')
    await page.getByLabel('From').selectOption('microphone')
    await assertUsable(page, 'Play in from the microphone')
    await press(page, 'Close', 'Done', 'Options')
    await assertUsable(page, 'This score')
    await page.getByRole('tab', { name: 'Gakufu' }).tap()
    await assertUsable(page, 'Options')
    await page.getByRole('button', { name: 'Pressing dev' }).tap()
    await page.locator('#changelog li').first().waitFor()
    await assertUsable(page, 'What changed')
    assert.deepEqual(errors, [])
  })
}
