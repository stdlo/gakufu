// On a phone: writing and selecting with taps, the menus, and what they save.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { newContext } from './app.ts'
import { savedScore } from './savedScore.ts'
import {
  assertUsable,
  newScore,
  notehead,
  openApp,
  openSample,
  press,
  selectedCount,
  stored,
  swipe,
  swipeToRest,
} from './phonePage.ts'

// Where the selection is laid over the music, which a zoom does not move.
function selectionPlaces(page: Page): Promise<(string | null)[]> {
  return page
    .locator('.overlay .selected')
    .evaluateAll((marks) => marks.map((mark) => mark.getAttribute('style')))
}

test('a note is written and changed with taps alone', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Tapped')
  await press(page, 'Notes', 'C5', 'E5')
  await press(page, 'Length: half note', 'G5')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'C5 quarter',
    'E5 quarter',
    'G5 half',
  ])

  await press(page, 'Notes', 'Previous note', 'Up a step')
  await press(page, 'Previous note', 'Down an octave', 'Down a step')
  await press(page, 'Next note', 'Next note', 'Delete')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'B3 quarter',
    'F5 quarter',
    'rest half',
  ])

  await press(page, 'Undo', 'Up an octave')
  assert.deepEqual(await stored(page, 'Tapped'), [
    'B3 quarter',
    'F5 quarter',
    'G6 half',
  ])
  await press(page, 'Undo', 'Redo')
  assert.equal((await stored(page, 'Tapped'))[2], 'G6 half')
  assert.deepEqual(errors, [])
})

test('with Stack on, taps on the keys stack onto the selected note, in whatever order the two are tapped', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Stacked')
  await press(page, 'Notes', 'C5', 'Stack', 'E5', 'G5')
  assert.deepEqual(await stored(page, 'Stacked'), [
    'C5 E5 G5 quarter',
    'rest quarter',
    'rest half',
  ])
  // On to the next beat, with Stack still on, and a step up between.
  await press(page, 'Next note', 'D4', 'Up a step', 'A4')
  await press(page, 'Previous note', 'Previous note', 'C6')
  assert.deepEqual(await stored(page, 'Stacked'), [
    'C5 E5 G5 C6 quarter',
    'E4 A4 quarter',
    'rest half',
  ])
  assert.deepEqual(errors, [])
})

test('with Stack on in a written score, a key and a tap on the staff add to a note and replace none', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes', 'Stack', 'G4')
  // The first chord has two of the heads now. The third note is an F, and
  // half a space over the fourth, a G, is an A.
  const [third, fourth] = [await notehead(page, 3), await notehead(page, 4)]
  await page.touchscreen.tap(third.x, fourth.y - 5)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 G4 quarter',
    'E4 quarter',
    'F4 A4 quarter',
    'G4 quarter',
  ])
  // The bar with the plus stands at the chord the next note goes into.
  const plus = await page.locator('.cursor.stacking').boundingBox()
  assert.ok(plus && Math.abs(plus.x - third.x) < 20)
  await press(page, 'C5')
  assert.equal((await stored(page, 'Ode to Joy'))[2], 'F4 A4 C5 quarter')
  assert.deepEqual(errors, [])
})

test(
  'while writing, a tap on the staff writes a note there and a scroll writes nothing',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Notes')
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

    // On the first note's line, where the third note is.
    await page.locator('.sheet').evaluate((sheet) => sheet.scrollTo(0, 0))
    await page.touchscreen.tap(third.x, first.y)
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'E4 quarter',
      'E4 quarter',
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

test('two quick taps on two heads of one chord pick one and then the other, and do not take the measure', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  // The first four heads are the right hand's, and then come the chord's.
  const [lowest, middle] = [await notehead(page, 4), await notehead(page, 5)]
  await page.touchscreen.tap(lowest.x, lowest.y)
  await page.touchscreen.tap(middle.x, middle.y)
  assert.deepEqual(
    await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
    ['Normal · One note', 'E3, 2 of 3 from the lowest'],
  )
  assert.equal(await page.locator('.overlay .picked').count(), 1)
  assert.deepEqual(errors, [])
})

test(
  'two fingers spread on the music zoom it and select nothing',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    const third = await notehead(page, 2)
    const opened = await selectionPlaces(page)
    await swipe(
      page,
      { from: third, to: { x: third.x - 80, y: third.y } },
      {
        from: { x: third.x + 40, y: third.y },
        to: { x: third.x + 120, y: third.y },
      },
    )
    const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1)
    assert.ok(scale > 1.5, `zoomed ${scale} times`)
    assert.deepEqual(await selectionPlaces(page), opened)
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
  await page.getByRole('searchbox', { name: 'Search scores' }).tap()
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.deepEqual(errors, [])
})

test('a saved copy opens again whatever ending the phone gave it, and the picker greys none out', async () => {
  const { page, errors } = await openApp()
  await press(page, 'More for Ode to Joy')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Save a copy' }).tap(),
  ])
  const buffer = await readFile(await download.path())
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).tap(),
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
  await press(phone, 'Edit')
  await phone.getByRole('toolbar', { name: 'Editing' }).waitFor()
  assert.equal((await savedScore(phone, 'Ode to Joy')).measures.length, 16)
  assert.deepEqual(errors, [])
})

test('Escape closes a menu and the command list when nothing has the focus', async () => {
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
  await press(page, 'Edit', 'Commands')
  await loseFocus()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog', { name: 'Commands' }).count(), 0)
  // It closes the list and no more: the score is still being edited.
  await page.getByRole('toolbar', { name: 'Editing' }).waitFor()
  assert.deepEqual(errors, [])
})

test('the command list outlives the keyboard being put away, and closes at a tap outside it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Commands')
  const search = page.getByRole('combobox', { name: 'Search commands' })
  await search.fill('add a measure before')
  await search.blur()
  await page.getByRole('option', { name: 'Add a measure before' }).tap()
  assert.deepEqual(await stored(page, 'Ode to Joy'), ['rest whole'])

  await press(page, 'Commands')
  await page.touchscreen.tap(195, 800)
  assert.equal(await page.getByRole('dialog', { name: 'Commands' }).count(), 0)
  assert.deepEqual(errors, [])
})

test('“This score”, Options, and Transpose have a button that closes them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  for (const name of ['This score', 'Options', 'Transpose']) {
    // The app's options open from the foot of the score's menu.
    if (name === 'Options') await press(page, 'This score')
    await press(page, name)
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
  await press(page, 'Edit')
  const write = page.getByRole('button', { name: 'Notes', exact: true })
  await write.tap()
  const ground = (button: typeof write) =>
    button.evaluate((element) => getComputedStyle(element).backgroundColor)
  // It has the mode's colour, as the mode's block on the status line has.
  assert.equal(await ground(write), await ground(page.locator('.status .mode')))
  // One in the bar under the score has the colour of any that is on, as the
  // quarter is, which was not the button tapped last.
  const quarter = page.getByRole('button', { name: 'Length: quarter note' })
  const stack = page.getByRole('button', { name: 'Stack', exact: true })
  assert.notEqual(await ground(stack), await ground(quarter))
  await stack.tap()
  assert.equal(await ground(stack), await ground(quarter))
  // Stack is named in the mode's block, as a part of Notes.
  assert.equal(
    await page.locator('.status .mode').textContent(),
    'Notes · Stack',
  )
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
  await page.getByRole('radio', { name: 'Dark' }).check()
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

// Each width that is tried, with the buttons of each kind.
const PHONES = [390, 360].flatMap((width) =>
  (['roomy', 'compact'] as const).map((density) => ({ width, density })),
)

for (const { width, density } of PHONES) {
  test(`on the library every control is named, large enough, and on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, 844, density)
    await assertUsable(page, 'The library')
    for (const panel of ['New score', 'Import PDF', 'Paste a tab', 'Options']) {
      await press(page, panel)
      await assertUsable(page, panel)
      await press(page, panel === 'Options' ? 'Close' : panel)
    }
    await press(page, 'More for Ode to Joy')
    await assertUsable(page, 'The menu')
    assert.deepEqual(errors, [])
  })

  test(`in the editor every control is named, large enough, and on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, 844, density)
    await openSample(page, 'Study in A minor')
    await assertUsable(page, 'Viewing')
    await press(page, 'Speed, 100%')
    await assertUsable(page, 'Speed')
    await press(page, 'Close', 'Edit', 'Fingering', 'Notes')
    await assertUsable(page, 'Writing notes')
    await press(page, 'Fingering', 'Transpose')
    await assertUsable(page, 'Transpose')
    await press(page, 'Close', 'Play in')
    await assertUsable(page, 'Play in')
    await page.getByLabel('From').selectOption('microphone')
    await assertUsable(page, 'Play in from the microphone')
    await press(page, 'Close', 'This score')
    await assertUsable(page, 'This score')
    await press(page, 'Options')
    await assertUsable(page, 'Options')
    await press(page, 'Pressing dev')
    await page.getByRole('heading', { name: 'On a phone' }).waitFor()
    await assertUsable(page, 'What changed')
    assert.deepEqual(errors, [])
  })
}

// The mode's word on the status line, whether its button shows it on, and
// whether the word's block is whole on the screen.
async function modeOn(page: Page, button: string) {
  const block = page.locator('.status .mode')
  const box = await block.boundingBox()
  const width = page.viewportSize()?.width ?? 0
  return {
    word: await block.textContent(),
    pressed: await page
      .getByRole('button', { name: button, exact: true })
      .getAttribute('aria-pressed'),
    onScreen: box !== null && box.x >= 0 && box.x + box.width <= width,
  }
}

for (const { width, density } of PHONES) {
  test(`every mode is entered and left by its button, and its word is read, on a screen ${width} wide, ${density}`, async () => {
    const { page, errors } = await openApp(width, 844, density)
    await openSample(page, 'Ode to Joy')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    await press(page, 'Edit')
    const on = { pressed: 'true', onScreen: true }
    assert.deepEqual(await modeOn(page, 'Normal'), { word: 'Normal', ...on })
    for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
      await press(page, mode)
      assert.deepEqual(await modeOn(page, mode), { word: mode, ...on })
      await assertUsable(page, mode)
      await press(page, 'Normal')
      assert.deepEqual(await modeOn(page, 'Normal'), { word: 'Normal', ...on })
      assert.equal(
        await page
          .getByRole('button', { name: mode, exact: true })
          .getAttribute('aria-pressed'),
        'false',
      )
    }
    // The Measures button pressed again is the M key: both staves.
    await press(page, 'Measures', 'Measures')
    assert.equal(
      await page.locator('.status .mode-detail').textContent(),
      '1 of 16 · both staves',
    )
    await press(page, 'View')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    assert.deepEqual(errors, [])
  })
}
