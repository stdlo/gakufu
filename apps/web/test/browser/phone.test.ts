// The app on a phone: a narrow touch screen, tapped and never clicked or
// typed on but for text.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore as emptyScore, scoreToFile, writeEvents } from '@gakufu/core'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, newContext } from './app.ts'
import { FOUR_TO_CHECK } from './fourToCheck.ts'
import { savedScore } from './savedScore.ts'

type Density = 'roomy' | 'compact'

// The app on a phone, in pixels as wide as most iPhones unless said, with
// the buttons as a phone has them unless others are chosen.
async function openApp(
  width = 390,
  height = 844,
  density?: Density,
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  if (density) {
    await page.addInitScript(
      (chosen) => localStorage.setItem('gakufu.settings', chosen),
      JSON.stringify({ density }),
    )
  }
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// A narrow phone's View and Edit say too which of them is on.
const SWITCH: Record<string, RegExp> = {
  View: /^View(, now editing)?$/,
  Edit: /^Edit(, now viewing)?$/,
}

async function press(page: Page, ...names: string[]): Promise<void> {
  for (const name of names) {
    await page
      .getByRole('button', { name: SWITCH[name] ?? name, exact: true })
      .tap()
  }
}

// Goes to a mode of editing: by its button on the editing bar, or on a short
// phone, whose bar has no row of modes, from the list that “More” opens.
async function toMode(page: Page, mode: string): Promise<void> {
  const row = page.locator('.bar.edit .modes')
  if (!(await row.isVisible())) {
    // “More” is tapped where it stands, as a finger taps it: the test
    // browser, asked to bring it into sight first, slides the bar under it.
    const more = page.getByRole('button', { name: 'More', exact: true })
    const box = await more.boundingBox()
    if (!box) throw new Error('The editing bar has no “More”')
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  }
  await press(page, mode)
}

async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).tap()
  await page.locator('.systems svg').first().waitFor()
}

async function newScore(page: Page, title: string): Promise<void> {
  await press(page, 'New score')
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Measures').fill('2')
  await press(page, 'Make a score')
  await page.locator('.systems svg').first().waitFor()
}

// The first staff's notes in a measure, as the library has them saved:
// 'G4 quarter', or 'rest half'.
async function stored(page: Page, title: string, measure = 0) {
  const score = await savedScore(page, title)
  const events =
    score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
  return events.map(({ notes, duration }) => {
    const names = notes.map(({ step, octave }) => `${step}${octave}`).join(' ')
    return `${names || 'rest'} ${duration.base}`
  })
}

// How many notes, rests, or chords are selected.
function selectedCount(page: Page): Promise<number> {
  return page.locator('.overlay .selected').count()
}

// Where the selection is laid over the music, which a zoom does not move.
function selectionPlaces(page: Page): Promise<(string | null)[]> {
  return page
    .locator('.overlay .selected')
    .evaluateAll((marks) => marks.map((mark) => mark.getAttribute('style')))
}

// The middle of the nth notehead of the page.
async function notehead(page: Page, index: number) {
  const box = await page
    .locator('.systems .vf-notehead')
    .nth(index)
    .boundingBox()
  assert.ok(box)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

type Point = { x: number; y: number }

// Draws a finger, or each of two, from one place to another, as a touch
// screen reports it. The second comes down after the first.
async function swipe(
  page: Page,
  ...fingers: { from: Point; to: Point }[]
): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map((point, id) => ({ ...point, id })),
    })
  const starts = fingers.map(({ from }) => from)
  for (const [index] of fingers.entries()) {
    await send('touchStart', starts.slice(0, index + 1))
  }
  for (let step = 1; step <= 10; step += 1) {
    await send(
      'touchMove',
      fingers.map(({ from, to }) => ({
        x: from.x + ((to.x - from.x) * step) / 10,
        y: from.y + ((to.y - from.y) * step) / 10,
      })),
    )
  }
  await send('touchEnd', [])
}

// Draws a finger as `swipe` does, and waits for what it set scrolling to
// stop: a finger that is lifted leaves what it threw going on for a while,
// and a tap then only stops it. The page says when each thing that scrolls
// has come to rest.
async function swipeToRest(
  page: Page,
  ...fingers: { from: Point; to: Point }[]
): Promise<void> {
  const scrolling = await page.evaluateHandle(() => {
    const going = new Set<EventTarget | null>()
    const watching = new AbortController()
    const heard = { capture: true, signal: watching.signal }
    document.addEventListener(
      'scroll',
      ({ target }) => going.add(target),
      heard,
    )
    document.addEventListener(
      'scrollend',
      ({ target }) => going.delete(target),
      heard,
    )
    return { going, watching }
  })
  await swipe(page, ...fingers)
  await scrolling.evaluate(
    ({ going, watching }) =>
      new Promise<void>((resolve) => {
        const look = () => {
          if (going.size > 0) {
            requestAnimationFrame(look)
            return
          }
          watching.abort()
          resolve()
        }
        // What the finger moved has said so by the frame after the next.
        requestAnimationFrame(() => requestAnimationFrame(look))
      }),
  )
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
        const text = await (await fetch(address)).text()
        return { during, starts: text.trimStart().slice(0, 5) }
      }),
    ),
  )
  assert.deepEqual(saved, [
    { during: 'click', starts: '{"for' },
    { during: 'click', starts: '<?xml' },
    { during: 'click', starts: 'MThd\0' },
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

// What on the page a finger or a screen reader would have trouble with:
// a control with no name, one smaller than a fingertip, and a text box that
// Safari would zoom into.
function troubles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = []
    const controls = document.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, summary, a:not(.import-pdf a), ' +
        '.fretboard .pick',
    )
    for (const control of controls) {
      if (!control.checkVisibility()) continue
      const label = control.closest('label')
      const name =
        control.getAttribute('aria-label') ??
        (label ?? control).textContent?.trim() ??
        ''
      if (name === '') found.push(`no name: ${control.outerHTML}`)
      const target = (label ?? control).getBoundingClientRect()
      if (target.width < 44 || target.height < 44) {
        found.push(`${name} is ${target.width} by ${target.height}`)
      }
      const isText = control.matches('input, select, textarea')
      if (
        isText &&
        Number.parseFloat(getComputedStyle(control).fontSize) < 16
      ) {
        found.push(`${name} has letters under 16 pixels`)
      }
    }
    return found
  })
}

// What is wider than the screen, and so slides sideways.
function sliding(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ['html', '.sheet', '.bar.top', '.bar.under'].filter((selector) => {
      const box = document.querySelector(selector)
      return box && box.scrollWidth > box.clientWidth
    }),
  )
}

async function assertUsable(page: Page, shown: string): Promise<void> {
  assert.deepEqual(await troubles(page), [], shown)
  assert.deepEqual(await sliding(page), [], shown)
}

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

test('the tools that work in a mode come first in the editing bar, in one order in every mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const spans = ['Crescendo', 'Diminuendo', 'Pedal', 'Octave lines']
  const whole = [
    ...['Undo', 'Redo', 'Length: whole note', 'Length: half note'],
    ...['Length: quarter note', 'Length: eighth note', 'Length: 16th note'],
    ...['Length: 32nd note', 'Length: 64th note'],
    ...['Dot', 'Triplet'],
    ...['Sharpen', 'Flatten', 'Tie', 'Slur', ...spans, 'Marks'],
    ...['Voice 1', 'Voice 2', 'Add a measure after'],
    ...['Measure', 'Line', 'Transpose', 'Play in'],
  ]
  const marks = ['Slur', 'Marks', 'Voice 1', 'Voice 2']
  const always = [
    ...['Add a measure after', 'Measure', 'Line'],
    ...['Transpose', 'Play in'],
  ]
  const working = {
    Normal: whole,
    Notes: whole.filter((name) => !spans.includes(name)),
    Fingers: ['Undo', 'Redo', 'Tie', ...marks, ...always],
    Lyrics: ['Undo', 'Redo', ...marks, ...always],
    Chords: ['Undo', 'Redo', ...marks, ...always],
    Measures: [
      ...whole.slice(0, whole.indexOf('Length: 32nd note')),
      ...['Sharpen', 'Flatten', 'Slur', ...spans, 'Marks'],
      ...['Voice 1', 'Voice 2', ...always],
    ],
  }
  for (const [mode, expected] of Object.entries(working)) {
    await press(page, mode)
    const tools = await page
      .locator('.bar.edit > :not(.modes) button')
      .evaluateAll((all) =>
        all
          .filter((tool) => tool.checkVisibility())
          .toSorted(
            (a, b) =>
              a.getBoundingClientRect().left - b.getBoundingClientRect().left,
          )
          .map((tool) => ({
            name: tool.getAttribute('aria-label') ?? tool.textContent ?? '',
            isDimmed: tool.getAttribute('aria-disabled') === 'true',
          })),
      )
    const first = tools.slice(0, expected.length)
    assert.deepEqual(
      first.map(({ name }) => name),
      expected,
      mode,
    )
    assert.equal(
      tools.every(({ isDimmed }, at) => isDimmed === at >= expected.length),
      true,
      mode,
    )
  }
  assert.deepEqual(errors, [])
})

test('a passage is fingered from the keys under the score, as notes are written from them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Fingers')
  await press(page, 'Finger 3', 'Finger 3', 'Finger 4', 'Finger 5')
  await press(page, 'Previous note', 'No finger for this note')
  await press(page, 'Previous note', 'Previous note', 'Previous note')
  await press(page, 'Remove the note’s fingers')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ notes }) => notes[0]?.finger,
    ),
    [3, undefined, 4, undefined],
  )
  // No note was touched.
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

for (const width of [390, 360]) {
  test(`a guitar's fretting and plucking fingers have their keys under the score on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Study in A minor')
    await press(page, 'Edit', 'Fingers')
    await assertUsable(page, 'Fingers on a guitar')
    await press(page, 'Open string', 'Plucking finger i', 'Fretting finger 2')
    await press(page, 'Previous note', 'Previous note', 'Plucking finger m')
    const score = await savedScore(page, 'Study in A minor')
    assert.deepEqual(
      score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
        .slice(0, 3)
        .map(({ notes }) => [notes[0]?.finger, notes[0]?.pluck]),
      [
        [0, undefined],
        [undefined, 'm'],
        [2, undefined],
      ],
    )
    assert.deepEqual(errors, [])
  })
}

for (const width of [390, 360]) {
  test(`the status line keeps the mode's word clear of what it says on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    // What of the line's text the mode's block lies over.
    const covered = () =>
      page.evaluate(() => {
        const block = document.querySelector('.status .mode')
        if (!block) throw new Error('The page has no status line')
        const { right, bottom } = block.getBoundingClientRect()
        return [...document.querySelectorAll('.status > :not(.mode)')]
          .filter((text) => {
            const box = text.getBoundingClientRect()
            return box.width > 0 && box.left < right && box.top < bottom - 1
          })
          .map((text) => text.textContent)
      })
    const line = page.locator('.status')
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Measures', 'Measures')
    assert.deepEqual(await covered(), [])
    // The measure is said once.
    assert.equal(await line.getByText('Measure 1 of 16').count(), 0)
    await page.getByRole('link', { name: 'Back to the library' }).tap()
    await openSample(page, 'Study in A minor')
    await press(page, 'Edit', 'Fingers')
    assert.deepEqual(await covered(), [])
    // A notice has a row of its own.
    await press(page, 'Open string', 'Undo', 'Measures', 'Measures')
    await line.getByText('This part has one staff.').waitFor()
    assert.deepEqual(await covered(), [])
    assert.deepEqual(errors, [])
  })
}

test("every mode's status line is one line with nothing cut short on a screen 360 wide", async () => {
  const { page, errors } = await openApp(360)
  const lineOf = () =>
    page.evaluate(() => {
      const line = document.querySelector('.status')
      const detail = line?.querySelector('.mode-detail')
      return {
        height: line?.getBoundingClientRect().height,
        isCut: detail ? detail.scrollWidth > detail.clientWidth : false,
      }
    })
  for (const instrument of ['piano', 'guitar']) {
    await press(page, 'New score')
    await page.getByLabel('Title').fill(instrument)
    await page.getByLabel('Instrument').selectOption(instrument)
    await page.getByLabel('Measures').fill('120')
    await press(page, 'Make a score')
    await page.locator('.systems svg').first().waitFor()
    // A line that says nothing of its mode is one line high.
    const oneLine = { height: (await lineOf()).height, isCut: false }
    await press(page, 'Notes', 'Stack', 'C4', 'E4', 'G4')
    for (const mode of ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures']) {
      await press(page, mode)
      assert.deepEqual(await lineOf(), oneLine, `${mode} on a ${instrument}`)
    }
    if (instrument === 'piano') {
      await press(page, 'Measures')
      assert.deepEqual(await lineOf(), oneLine, 'both staves')
    }
    await page.getByRole('link', { name: 'Back to the library' }).tap()
  }
  assert.deepEqual(errors, [])
})

test('a string at a fret is pressed on the neck with a finger, and what is selected is in sight there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Study in A minor')
  await press(page, 'Edit', 'Fingering')
  // The panel ends where the keys start, so all of it can be scrolled to.
  const edgeOf = (selector: string, edge: 'top' | 'bottom') =>
    page
      .locator(selector)
      .evaluate((box, side) => box.getBoundingClientRect()[side], edge)
  assert.equal(
    await edgeOf('.side', 'bottom'),
    await edgeOf('.bar.under', 'top'),
  )
  const place = (name: string) => page.locator('.pick', { hasText: name })
  // The sample starts on the open A string. A finger's middle is up to 21
  // pixels from the place it is meant for.
  const box = await place('String 4, fret 2').boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(
    box.x + box.width / 2 + 21,
    box.y + box.height / 2 - 21,
  )
  await page.getByRole('img', { name: 'string 4 fret 2' }).waitFor()
  // The next note is on that string alone. Moved far up the neck, it is slid
  // into sight when it is come back to.
  await press(page, 'Next note')
  const farUp = place('String 4, fret 12')
  await farUp.scrollIntoViewIfNeeded()
  await farUp.tap()
  const moved = page.getByRole('img', { name: 'string 4 fret 12' })
  await moved.waitFor()
  await press(page, 'Next note')
  await moved.waitFor({ state: 'detached' })
  await page.locator('.neck-slide').evaluate((neck) => {
    neck.scrollLeft = 0
  })
  await press(page, 'Previous note')
  await moved.waitFor()
  const held = page.locator('.fretboard .held circle')
  const dot = await held.boundingBox()
  assert.ok(dot && dot.x >= 0 && dot.x + dot.width <= 390)
  assert.deepEqual(errors, [])
})

test('“More” stays at the end of the editing bar, and lists what stands furthest along it, one tap away', async () => {
  const { page, errors } = await openApp(320)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const more = page.getByRole('button', { name: 'More', exact: true })
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  const before = await more.boundingBox()
  assert.ok(before && before.x + before.width <= 320)
  await page.locator('.bar.edit').evaluate((bar) => {
    bar.scrollLeft = 200
  })
  assert.deepEqual(await more.boundingBox(), before)
  for (const name of [
    ...['Measure', 'Marks', 'Octave lines'],
    ...['Transpose', 'Play in'],
  ]) {
    await more.tap()
    await assertUsable(page, 'More')
    await list.getByRole('button', { name, exact: true }).tap()
    await page.getByRole('dialog', { name, exact: true }).waitFor()
    assert.equal(await list.isVisible(), false)
    await press(page, 'Close')
  }
  await more.tap()
  await list.getByRole('button', { name: 'Add a measure' }).tap()
  assert.equal(await list.isVisible(), false)
  await page.getByText('Measure 1 of 17').waitFor()
  assert.deepEqual(errors, [])
})

test('in Measures the All key under the score selects every measure on both staves', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures', 'All')
  assert.equal(
    await page.locator('.status .mode-detail').textContent(),
    'measures 1 to 16 of 16 · both staves',
  )
  assert.deepEqual(errors, [])
})

test('in Measures the repeat signs and the endings have their keys under the score', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Measures')
  await press(page, 'Repeat signs')
  await press(page, 'Next measure')
  await press(page, 'Next measure', 'Next measure')
  await page.getByRole('button', { name: /^First ending/ }).tap()
  await press(page, 'Next measure', 'Next measure')
  await page.getByRole('button', { name: /^Second ending/ }).tap()
  const { measures } = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    measures
      .slice(0, 7)
      .map(({ repeatStart, ending, repeatEnd }) => [
        repeatStart,
        ending?.join(),
        repeatEnd,
      ]),
    [
      [true, undefined, true],
      [undefined, undefined, undefined],
      [undefined, undefined, undefined],
      [undefined, '1', true],
      [undefined, '2', undefined],
      [undefined, '2', undefined],
      [undefined, undefined, undefined],
    ],
  )
  assert.deepEqual(errors, [])
})

test('while words are typed, the keys under the score move the box and change no note', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  const bar = page.getByRole('toolbar', { name: 'Notes' })
  assert.deepEqual(
    await bar
      .getByRole('button')
      .evaluateAll((keys) =>
        keys.map((key) => key.ariaLabel ?? key.textContent),
      ),
    [
      'Previous verse',
      'Next verse',
      'Earlier',
      'Later',
      'As text',
      'Carry word on with a hyphen',
      'Previous note',
      'Next note',
    ],
  )
  await page.keyboard.insertText('Freu')
  await press(page, 'Next note')
  await page.keyboard.insertText('de')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ lyrics }) => lyrics?.[0]?.text,
    ),
    ['Freu', 'de', undefined, undefined],
  )
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'G4 quarter',
  ])
  assert.deepEqual(errors, [])
})

for (const density of ['roomy', 'compact'] as const) {
  test(`on the narrowest phones nothing slides sideways, and the keys are as wide as a finger, ${density}`, async () => {
    const { page, errors } = await openApp(320, 844, density)
    assert.deepEqual(await sliding(page), [])
    await openSample(page, 'Study in A minor')
    assert.deepEqual(await sliding(page), [])
    await press(page, 'Edit')
    for (const mode of ['Notes', 'Fingers', 'Measures', 'Normal']) {
      await press(page, mode)
      await assertUsable(page, mode)
    }
    await press(page, 'Notes')
    assert.equal(await page.getByRole('button', { name: 'Rest' }).count(), 1)
    assert.deepEqual(errors, [])
  })
}

test('on a phone the words on the keys under the score are each on one line', async () => {
  for (const width of [390, 360, 340]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    for (const mode of ['Notes', 'Measures', 'Normal']) {
      await press(page, mode)
      const wrapped = await page
        .locator('.bar.under .tool > span')
        .evaluateAll((words) =>
          words.flatMap((word) => {
            const range = document.createRange()
            range.selectNodeContents(word)
            const tops = [...range.getClientRects()].map(({ top }) => top)
            return new Set(tops).size > 1 ? [word.textContent] : []
          }),
        )
      assert.deepEqual(wrapped, [], `${mode} at ${width}`)
      await assertUsable(page, `${mode} at ${width}`)
    }
    assert.deepEqual(errors, [])
  }
})

test('on a tablet what is said of copying and of playing names the button to tap', async () => {
  const { page, errors } = await openApp(768, 1024)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Copy')
  await page.getByText('Copied 1 note. Next: “Paste”.').waitFor()
  await press(page, 'Play')
  await page.getByText('Playing. “Pause” stops it.').waitFor()
  assert.deepEqual(errors, [])
})

// Where the controls of the top bar start and end, View and Edit as one.
function topBar(page: Page): Promise<{ left: number; right: number }[]> {
  return page
    .locator('.bar.top > :not(.score-name):visible')
    .evaluateAll((controls) =>
      controls.map((control) => {
        const { left, right } = control.getBoundingClientRect()
        return { left, right }
      }),
    )
}

for (const [width, gap] of [
  [390, 4],
  [360, 4],
  [340, 4],
  [320, 2],
] as const) {
  test(`the top bar is one row with every control in one place and none touching, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    const viewing = await topBar(page)
    assert.equal(viewing.length, 7)
    for (const [index, { right }] of viewing.slice(0, -1).entries()) {
      const next = viewing[index + 1]?.left ?? 0
      // Half a pixel forgives where the browser rounds.
      assert.ok(next - right >= gap - 0.5, `${next - right} after ${index}`)
    }
    await press(page, 'This score', 'Close')
    await assertUsable(page, 'Viewing')
    await press(page, 'Edit')
    assert.deepEqual(await topBar(page), viewing)
    await assertUsable(page, 'Editing')
    await press(page, 'View')
    assert.equal(await page.locator('.status .mode').textContent(), 'View')
    assert.deepEqual(errors, [])
  })
}

for (const [width, gap] of [
  [390, 4],
  [360, 4],
  [320, 2],
] as const) {
  test(`the count of what is left to check stands in the top bar's one row in Fingering's place, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    const without = await topBar(page)
    await page.goBack()
    await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
    const count = page.locator('.bar.top .to-check')
    await count.waitFor()
    await page.locator('.systems svg').first().waitFor()
    const places = await topBar(page)
    assert.deepEqual(
      places.toSorted((one, other) => one.left - other.left),
      without,
    )
    for (const [index, { right }] of without.slice(0, -1).entries()) {
      const next = without[index + 1]?.left ?? 0
      assert.ok(next - right >= gap - 0.5, `${next - right} after ${index}`)
    }
    assert.equal(
      await page.locator('.bar.top').getByText('Fingering').isVisible(),
      false,
    )
    await assertUsable(page, 'To check')
    assert.deepEqual(errors, [])
  })
}

test('with something to check the top bar holds every control, and no tag covers the number of a line’s first measure, at every width from 320 up', async () => {
  for (const isTouch of [true, false]) {
    const context = await newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: isTouch,
      isMobile: isTouch,
    })
    const page = await context.newPage()
    await page.goto(address)
    await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
    await page.locator('.bar.top .to-check').waitFor()
    await page.locator('.overlay .check-mark').first().waitFor()
    const overflowing: number[] = []
    // Every 20 pixels, and right past each width where the bar changes.
    const widths = Array.from({ length: 49 }, (_, step) => 320 + 20 * step)
    for (const width of [...widths, 336, 382, 521, 661, 801, 1271]) {
      await page.setViewportSize({ width, height: 800 })
      // The bar is fitted in the frame after its new width is seen.
      const isWhole = await page.locator('.bar.top').evaluate(async (bar) => {
        for (let frame = 0; frame < 3; frame += 1) {
          await new Promise(requestAnimationFrame)
        }
        return bar.scrollWidth <= bar.clientWidth
      })
      if (!isWhole) overflowing.push(width)
    }
    assert.deepEqual(overflowing, [], isTouch ? 'a finger' : 'a mouse')

    // Its second line starts with a measure to check here, the fourth.
    await page.setViewportSize({ width: 540, height: 800 })
    const number = page.locator('.systems text').getByText('4', { exact: true })
    const tag = page.locator('.overlay .check-tag', { hasText: 'long' })
    await number.waitFor()
    await page.waitForFunction(
      () => document.querySelectorAll('.systems svg').length === 2,
    )
    const [printed, over] = await Promise.all([
      number.boundingBox(),
      tag.boundingBox(),
    ])
    assert.ok(printed && over)
    assert.ok(over.x >= printed.x + printed.width, 'the tag is past the number')
  }
})

test('a narrow phone shows the half of View and Edit that is not on, whose name says both', async () => {
  const { page, errors } = await openApp(320)
  await openSample(page, 'Ode to Joy')
  const half = page
    .getByRole('group', { name: 'Viewing or editing' })
    .getByRole('button')
  assert.equal(await half.count(), 1)
  await page
    .getByRole('button', { name: 'Edit, now viewing', exact: true })
    .tap()
  assert.equal(await half.count(), 1)
  await page
    .getByRole('button', { name: 'View, now editing', exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})

test("the speed's button opens its slider, and says the speed as the heading there does", async () => {
  const { page, errors } = await openApp(360)
  await openSample(page, 'Ode to Joy')
  const slider = page.getByRole('slider', { name: 'Playback speed' })
  assert.equal(await slider.count(), 0)
  await press(page, 'Speed, 100%')
  await slider.fill('0.7')
  await assertUsable(page, 'Speed')
  await page.getByRole('heading', { name: 'Speed, 70%' }).waitFor()
  await press(page, 'Close')
  await slider.waitFor({ state: 'hidden' })
  const opener = page.getByRole('button', { name: 'Speed, 70%', exact: true })
  assert.equal(await opener.textContent(), '70%')
  // What is read is as large as the page's own letters.
  const [value, own] = await opener.evaluate((tool) =>
    [tool, document.documentElement].map(
      (one) => getComputedStyle(one).fontSize,
    ),
  )
  assert.equal(value, own)
  assert.deepEqual(errors, [])
})

test('words are typed under the last note of a line without the page sliding', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const last = await notehead(page, 3)
  await page.touchscreen.tap(last.x, last.y)
  await press(page, 'Edit', 'Lyrics')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  await box.fill('joy')
  await assertUsable(page, 'The box for words')
  await box.press('Enter')
  await page.getByText('joy', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
})

test(
  'lyrics move from note to note with a keyboard that names no key',
  chromiumOnly(
    'Only Chromium lets a test type as a keyboard that composes a word',
  ),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Lyrics')
    // An Android keyboard puts text in without saying which key was pressed:
    // a letter or a sign at a time, or the word being made with what ends it.
    await page.keyboard.insertText('Joy')
    await page.keyboard.insertText('-')
    await page.keyboard.insertText('ful')
    await page.keyboard.insertText(' ')
    const session = await page.context().newCDPSession(page)
    for (const text of ['jo', 'joy', 'joy ']) {
      await session.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      })
    }
    await page.keyboard.insertText('ful')
    await page.keyboard.press('Enter')
    const score = await savedScore(page, 'Ode to Joy')
    const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
    assert.deepEqual(
      events?.map(({ lyrics }) => lyrics),
      [
        [{ verse: 1, text: 'Joy', hyphenAfter: true }],
        [{ verse: 1, text: 'ful' }],
        [{ verse: 1, text: 'joy' }],
        [{ verse: 1, text: 'ful' }],
      ],
    )
    assert.deepEqual(errors, [])
  },
)

// What has the keyboard: a text box by its name, or the tag of anything
// else.
function focused(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement
    return active?.getAttribute('aria-label') ?? active?.tagName ?? null
  })
}

test('the keys under the score carry a word on, change the verse, and move a verse’s words, and the lyric box keeps the keyboard', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  await page.keyboard.insertText('Joy')
  await press(page, 'Carry word on with a hyphen')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.insertText('ful')
  // A new verse starts under the first word of the one over it.
  await press(page, 'Next verse')
  assert.equal(await focused(page), 'Lyric, verse 2')
  await page.keyboard.insertText('Sing')
  await press(page, 'Previous verse', 'Later')
  assert.equal(await focused(page), 'Lyric, verse 1')
  await page.keyboard.press('Enter')
  const score = await savedScore(page, 'Ode to Joy')
  const events = score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events
  assert.deepEqual(
    events?.map(({ lyrics }) => lyrics),
    [
      [{ verse: 2, text: 'Sing' }],
      [{ verse: 1, text: 'Joy', hyphenAfter: true }],
      [{ verse: 1, text: 'ful' }],
      undefined,
    ],
  )
  assert.deepEqual(errors, [])
})

test('the verses are typed as text with a button for each mark, which leaves the keyboard up, and Keep puts them under the notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics', 'As text')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText('Joy')
  await press(page, 'Hyphen: next syllable')
  await page.keyboard.insertText('ful')
  await press(page, 'Underscore: hold a note')
  assert.equal(await focused(page), 'Words as text')
  await page.keyboard.insertText(' sing')
  assert.equal(await page.getByRole('textbox').inputValue(), 'Joy-ful_ sing')
  assert.deepEqual(await troubles(page), [])
  assert.deepEqual(await sliding(page), [])
  await press(page, 'Keep')
  const score = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
      ({ lyrics }) => lyrics,
    ),
    [
      [{ verse: 1, text: 'Joy', hyphenAfter: true }],
      [{ verse: 1, text: 'ful' }],
      undefined,
      [{ verse: 1, text: 'sing' }],
    ],
  )
  assert.deepEqual(errors, [])
})

test('keys are named in the command list on a tablet, and not on a phone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Commands')
  const key = page
    .getByRole('option', { name: 'Undo' })
    .getByText('Ctrl+Z', { exact: false })
  assert.equal(await key.isVisible(), false)
  await page.setViewportSize({ width: 820, height: 1180 })
  assert.equal(await key.isVisible(), true)
  assert.deepEqual(errors, [])
})

// What can be slid in what is open over the page: sideways never, and up
// and down only when it is taller than the screen leaves it.
function slides(page: Page, id: string) {
  return page.locator(`#${id} .popover-body`).evaluate((body) => ({
    sideways: body.scrollWidth > body.clientWidth,
    upAndDown: body.scrollHeight > body.clientHeight,
  }))
}

test('the colours stand in one row on the narrowest phone, each large enough for a finger', async () => {
  const { page, errors } = await openApp(320)
  await press(page, 'Options')
  const swatches = await page
    .getByRole('group', { name: 'Colour' })
    .locator('label')
    .evaluateAll((labels) =>
      labels.map((label) => {
        const { top, width, height } = label.getBoundingClientRect()
        return { top, isLarge: width >= 44 && height >= 44 }
      }),
    )
  assert.equal(swatches.length, 6)
  assert.deepEqual(
    swatches.map(({ isLarge }) => isLarge),
    [true, true, true, true, true, true],
  )
  assert.equal(new Set(swatches.map(({ top }) => top)).size, 1)
  assert.equal((await slides(page, 'options')).sideways, false)
  assert.deepEqual(await sliding(page), [])
  assert.deepEqual(errors, [])
})

test('Options is whole on a phone’s screen, with nothing to slide, and “This score”, which has the sounds too, slides up and down alone', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options')
  assert.deepEqual(await slides(page, 'options'), {
    sideways: false,
    upAndDown: false,
  })
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'This score')
  assert.deepEqual(await slides(page, 'this-score'), {
    sideways: false,
    upAndDown: true,
  })
  assert.deepEqual(errors, [])
})

test('an open score is saved and exported from its own menu, each file within the tap', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // Safari may refuse a file saved after the tap. The print window can't
  // be driven, so the page notes that it was asked for, and when.
  await page.evaluate(() => {
    const saved: string[] = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function save() {
      saved.push(`${window.event?.type} ${this.href}`)
      document.body.dataset.saved = saved.join('\n')
      click.call(this)
    }
    window.print = () => {
      document.body.dataset.printed = window.event?.type
    }
  })
  await press(page, 'This score')
  for (const [item, name] of [
    ['Save a copy', 'Ode to Joy.gakufu'],
    ['Export MusicXML', 'Ode to Joy.musicxml'],
    ['Export MIDI', 'Ode to Joy.mid'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      press(page, item),
    ])
    assert.equal(download.suggestedFilename(), name)
  }
  await press(page, 'Export PDF')
  assert.deepEqual(
    await page.evaluate(async () => ({
      printed: document.body.dataset.printed,
      saved: await Promise.all(
        (document.body.dataset.saved ?? '').split('\n').map(async (line) => {
          const [during, address = ''] = line.split(' ')
          const text = await (await fetch(address)).text()
          return { during, starts: text.trimStart().slice(0, 5) }
        }),
      ),
    })),
    {
      printed: 'click',
      saved: [
        { during: 'click', starts: '{"for' },
        { during: 'click', starts: '<?xml' },
        { during: 'click', starts: 'MThd\0' },
      ],
    },
  )
  // The menu is still open, for the next thing done with the score.
  await page.getByRole('heading', { name: 'This score' }).waitFor()
  assert.deepEqual(errors, [])
})

// How large the letters and the search box are, and how high the bar of a
// score with its two rows of keys leaves the music.
function sizes(page: Page) {
  return page.evaluate(() => {
    const search = document.querySelector('input[type=search]')
    const row = document.querySelector('.library .rows > li')
    return {
      density: document.documentElement.dataset.density,
      letters: Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      ),
      control: search?.getBoundingClientRect().height,
      row: row?.getBoundingClientRect().height ?? 0,
    }
  })
}

test('a phone starts compact, with smaller letters and closer rows than roomy and controls as high for a finger', async () => {
  const { page: phone, errors } = await openApp()
  const { page: roomyPhone } = await openApp(390, 844, 'roomy')
  const compact = await sizes(phone)
  const roomy = await sizes(roomyPhone)
  assert.deepEqual(
    [compact.density, compact.letters, compact.control],
    ['compact', 14, 44],
  )
  assert.deepEqual(
    [roomy.density, roomy.letters, roomy.control],
    ['roomy', 15, 44],
  )
  assert.ok(compact.row < roomy.row - 4)
  assert.deepEqual(errors, [])
})

test('what is chosen besides leaves the buttons as the device has them, and roomy is kept once chosen', async () => {
  const { page, errors } = await openApp()
  await press(page, 'Options')
  await page.getByRole('radio', { name: 'Teal' }).check()
  assert.deepEqual(
    await page.evaluate(() => localStorage.getItem('gakufu.settings')),
    JSON.stringify({ samples: 'given', accent: 'teal' }),
  )
  await page.getByRole('radio', { name: 'Roomy' }).check()
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal((await sizes(page)).density, 'roomy')
  assert.deepEqual(errors, [])
})

test("a part's sounds fit a phone: each on a row of its own, as high as a finger, with nothing to slide sideways", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'This score')
  const rows = await page.locator('.sounds > div').evaluateAll((all) =>
    all.map((row) => {
      const [choose, hear] = [...row.querySelectorAll('button')].map((button) =>
        button.getBoundingClientRect(),
      )
      return {
        height: Math.min(choose?.height ?? 0, hear?.height ?? 0),
        left: choose?.left ?? -1,
        right: hear?.right ?? Infinity,
        isOneRow: choose?.top === hear?.top,
      }
    }),
  )
  assert.equal(rows.length, 8)
  for (const row of rows) {
    assert.ok(row.height >= 44)
    assert.ok(row.left >= 0 && row.right <= 390)
    assert.equal(row.isOneRow, true)
  }
  const body = page.locator('#this-score .popover-body')
  assert.equal(
    await body.evaluate((box) => box.scrollWidth <= box.clientWidth),
    true,
  )
  await page
    .getByRole('button', { name: 'Steel-string guitar, Loads 0.8 MB' })
    .tap()
  assert.equal(
    (await savedScore(page, 'Ode to Joy')).parts[0]?.sound,
    'steel-guitar',
  )
  assert.deepEqual(errors, [])
})

test('Options on a phone has the round label, in the form each look gives it, which opens what changed', async () => {
  const { page, errors } = await openApp()
  for (const look of ['Label', 'Plain', 'Treatise', 'Riso']) {
    await press(page, 'Options')
    await page.getByRole('radio', { name: look }).check()
    await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
    const label = page.locator('#options .sticker')
    // Its own size, since a look may turn it a little.
    const size = await label.evaluate((disc) =>
      disc instanceof HTMLElement ? [disc.offsetWidth, disc.offsetHeight] : [],
    )
    assert.deepEqual(size, [92, 92], look)
    await label.getByRole('button', { name: 'Pressing dev' }).tap()
    const changes = page.getByRole('dialog', { name: 'What changed' })
    await changes.getByText('This is build dev.').waitFor()
    await press(page, 'Close')
  }
  assert.deepEqual(errors, [])
})

// Where each thing that a finger could move has been scrolled to, across and
// down, and where the bars stand.
function places(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const found: Record<string, number> = {}
    for (const box of document.querySelectorAll('*')) {
      const name = box === document.documentElement ? 'page' : box.className
      if (box.scrollLeft !== 0) found[`${name} across`] = box.scrollLeft
      if (box.scrollTop !== 0) found[`${name} down`] = box.scrollTop
    }
    for (const bar of document.querySelectorAll('.bar, .status')) {
      found[`the place of ${bar.className}`] = bar.getBoundingClientRect().top
    }
    return found
  })
}

// What has moved between one time and another.
function moved(
  before: Record<string, number>,
  after: Record<string, number>,
): string[] {
  return Object.keys({ ...before, ...after }).filter(
    (name) => before[name] !== after[name],
  )
}

// Draws a finger from the middle of something, or of what the bars leave in
// sight of something on the score's page, and lets the page settle.
async function swipeOn(
  page: Page,
  selector: string,
  { across = 0, down = 0 }: { across?: number; down?: number },
): Promise<void> {
  const from = await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { left, width, top, bottom } = element.getBoundingClientRect()
      const sheet = element.closest('.sheet')?.getBoundingClientRect()
      const highest = Math.max(top, sheet?.top ?? top)
      const lowest = Math.min(bottom, sheet?.bottom ?? bottom)
      return { x: left + width / 2, y: (highest + lowest) / 2 }
    })
  await swipeToRest(page, {
    from,
    to: { x: from.x + across, y: from.y + down },
  })
}

const UP = { down: -100 }
const DOWN = { down: 100 }
const LEFT = { across: -100 }

for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  test(
    `a swipe moves the tools sideways, the score up, and nothing else, on a screen ${width} wide`,
    chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
    async () => {
      const { page, errors } = await openApp(width, height)
      await openSample(page, 'Ode to Joy')
      await press(page, 'Edit')
      await toMode(page, 'Notes')
      const start = await places(page)
      const undo = '.bar.edit [aria-label="Undo"]'
      // A short phone has no row of modes.
      const modes = height > 600 ? ['.bar.edit .modes'] : []
      for (const [box, way] of [
        ...[undo, ...modes, '.bar.top', '.bar.under', '.status'].map(
          (bar) => [bar, UP] as const,
        ),
        ...[...modes, '.bar.top', '.bar.under', '.heading'].map(
          (bar) => [bar, LEFT] as const,
        ),
        ['.entry-piano', UP] as const,
      ]) {
        await swipeOn(page, box, way)
        assert.deepEqual(moved(start, await places(page)), [], `${box}`)
      }
      await swipeOn(page, '.overlay .cursor', UP)
      const read = await places(page)
      assert.deepEqual(moved(start, read), ['sheet down'])
      await swipeOn(page, '.bar.edit [aria-label="Length: half note"]', LEFT)
      const slid = await places(page)
      assert.deepEqual(moved(read, slid), ['bar edit across'])
      await swipeOn(page, '.entry-piano', LEFT)
      assert.deepEqual(moved(slid, await places(page)), ['entry-piano across'])
      assert.deepEqual(errors, [])
    },
  )
}

test(
  'what is open over the page scrolls up and down alone, and the page behind it stays put',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp(320, 480)
    await press(page, 'Options')
    const start = await places(page)
    const body = '#options .popover-body'
    await swipeOn(page, '#options .popover-heading', UP)
    assert.deepEqual(moved(start, await places(page)), [])
    await swipeOn(page, body, LEFT)
    assert.deepEqual(moved(start, await places(page)), [])
    for (let count = 0; count < 8; count += 1) await swipeOn(page, body, UP)
    assert.deepEqual(moved(start, await places(page)), ['popover-body down'])
    for (let count = 0; count < 9; count += 1) await swipeOn(page, body, DOWN)
    assert.deepEqual(moved(start, await places(page)), [])
    await press(page, 'Close')
    // The page is longer than the screen, and scrolls again.
    await swipeOn(page, '.library .rows', UP)
    assert.deepEqual(moved(start, await places(page)), ['page down'])
    assert.deepEqual(errors, [])
  },
)

for (const [width, height] of [
  [320, 568],
  [844, 390],
] as const) {
  test(`no box has room to scroll the wrong way on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    // What scrolls sideways, and is not a row of tools or keys, the neck, or
    // lines that are typed or copied; and a row that scrolls up and down.
    const wrong = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((box) => {
            const { overflowX, overflowY } = getComputedStyle(box)
            const isRow = box.matches('.bar, .neck-slide, .entry-piano')
            const slides =
              overflowX === 'auto' && box.scrollWidth > box.clientWidth
            const climbs =
              overflowY !== 'visible' && box.scrollHeight > box.clientHeight
            return (
              (slides && !isRow && !box.matches('textarea, dd')) ||
              (climbs && isRow)
            )
          })
          .map((box) => box.className),
      )
    for (const name of ['New score', 'Import PDF', 'Paste a tab', 'Options']) {
      await press(page, name)
      assert.deepEqual(await wrong(), [], name)
      await press(page, 'Close')
    }
    await openSample(page, 'Study in A minor')
    assert.deepEqual(await wrong(), [], 'View')
    await press(page, 'Edit', 'Fingering')
    const modes = ['Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures', 'Normal']
    for (const mode of modes) {
      await toMode(page, mode)
      assert.deepEqual(await wrong(), [], mode)
    }
    for (const name of ['Transpose', 'Play in']) {
      await press(page, name)
      assert.deepEqual(await wrong(), [], name)
      await press(page, 'Close')
    }
    await press(page, 'Commands')
    assert.deepEqual(await wrong(), [], 'Commands')
    assert.deepEqual(errors, [])
  })
}

test("a score's menu that opens at the foot of the screen is scrolled into sight whole", async () => {
  const { page, errors } = await openApp(390, 480)
  await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).tap()
  await page
    .getByRole('button', { name: /^More for/ })
    .last()
    .tap()
  const box = await page.getByRole('menu').boundingBox()
  assert.ok(box && box.y >= 0 && box.y + box.height <= 480)
  assert.deepEqual(errors, [])
})

test("the keys, the status line, and the box for words stay over a phone's keyboard", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Lyrics')
  // A keyboard leaves the page its height and makes less of it seen.
  const keyboard = (height: number, offsetTop: number) =>
    page.evaluate(
      (seen) => {
        const viewport = window.visualViewport
        if (!viewport) throw new Error('The browser has no visual viewport')
        for (const [name, value] of Object.entries(seen)) {
          Object.defineProperty(viewport, name, { value, configurable: true })
        }
        viewport.dispatchEvent(new Event('resize'))
      },
      { height, offsetTop },
    )
  const edgesOf = async (selector: string) => {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box)
    return { top: box.y, bottom: box.y + box.height }
  }
  await keyboard(460, 30)
  assert.equal((await edgesOf('.bar.top')).top, 30)
  assert.equal((await edgesOf('.status')).bottom, 490)
  const [words, keys] = [
    await edgesOf('.text-entry'),
    await edgesOf('.bar.under'),
  ]
  assert.ok(words.bottom <= keys.top)
  await keyboard(844, 0)
  assert.equal((await edgesOf('.bar.top')).top, 0)
  assert.equal((await edgesOf('.status')).bottom, 844)
  assert.deepEqual(errors, [])
})

// The middle of the part of a piano key that is its own: the lower part of a
// white one, and the upper part of a black one.
async function pianoKey(page: Page, name: string): Promise<Point> {
  const key = page.getByRole('button', { name, exact: true })
  await key.scrollIntoViewIfNeeded()
  const box = await key.boundingBox()
  assert.ok(box, name)
  return { x: box.x + box.width / 2, y: box.y + box.height - 20 }
}

// The names of the piano keys that are whole on the screen, from the left.
function keysInSight(page: Page): Promise<(string | null)[]> {
  return page.locator('.entry-piano button').evaluateAll((keys) =>
    keys
      .filter((key) => {
        const { left, right } = key.getBoundingClientRect()
        return left >= -0.5 && right <= window.innerWidth + 0.5
      })
      .map((key) => key.getAttribute('aria-label')),
  )
}

for (const width of [390, 360, 320]) {
  test(`a piano key writes its pitch in its octave, spelled in the key signature, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, 664)
    await press(page, 'New score')
    await page.getByLabel('Title').fill('Keys')
    await page.getByLabel('Key').selectOption('E♭ major')
    await press(page, 'Make a score')
    await page.locator('.systems svg').first().waitFor()
    await press(page, 'Notes')
    await assertUsable(page, 'Notes with the piano keys')
    // An empty staff opens at the octave in its middle, from C to B.
    const opened = await keysInSight(page)
    assert.equal(opened.includes('C4') && opened.includes('B4'), true)
    for (const name of ['D4', 'E♭4', 'D5', 'G♭2']) {
      const { x, y } = await pianoKey(page, name)
      await page.touchscreen.tap(x, y)
    }
    const score = await savedScore(page, 'Keys')
    assert.deepEqual(
      score.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events.map(
        ({ notes }) => notes.map((n) => [n.step, n.alter, n.octave]),
      ),
      [[['D', 0, 4]], [['E', -1, 4]], [['D', 0, 5]], [['G', -1, 2]]],
    )
    assert.deepEqual(errors, [])
  })
}

test('the piano keys open at the octave of the note at the cursor, follow it, and show it lit', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  const lit = () =>
    page
      .locator('.entry-piano [data-lit]')
      .evaluateAll((keys) => keys.map((key) => key.getAttribute('aria-label')))
  const has = async (...names: string[]) => {
    const seen = await keysInSight(page)
    return names.every((name) => seen.includes(name))
  }
  assert.deepEqual(await lit(), ['E4'])
  assert.equal(await has('C4', 'B4'), true)
  // The left hand's first chord, whose staff is the lower one.
  await press(page, 'Normal')
  // The first four heads are the right hand's, and then come the chord's.
  const chord = await notehead(page, 4)
  await page.touchscreen.tap(chord.x, chord.y)
  await press(page, 'Notes')
  assert.deepEqual(await lit(), ['C3', 'E3', 'G3'])
  assert.equal(await has('C3', 'B3'), true)
  assert.deepEqual(errors, [])
})

test('the piano keys go to the octave of a clef that changes inside a measure', async () => {
  const { page, errors } = await openApp()
  const score = emptyScore({
    id: 'turned',
    title: 'Turned',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  // Two half rests, the second in the bass clef.
  const measure = score.parts[0]?.staves[0]?.measures[0]
  assert.ok(measure)
  measure.clefChanges = [{ at: 13440, clef: 'bass' }]
  measure.voices = [
    {
      events: [0, 1].map(() => ({
        duration: { base: 'half', dots: 0 },
        notes: [],
      })),
    },
  ]
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Turned.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page
    .getByRole('heading', { name: 'Turned', level: 1 })
    .waitFor({ state: 'attached' })
  await press(page, 'Edit', 'Notes')
  const opened = await keysInSight(page)
  assert.equal(opened.includes('C4') && opened.includes('B4'), true)
  await press(page, 'Next note')
  const after = await keysInSight(page)
  assert.equal(after.includes('C3') && after.includes('B3'), true)
  assert.deepEqual(errors, [])
})

// Opens a piano score of two half notes, C4 and C6, with the piano keys shown
// while viewing. The two are further apart than a phone is wide.
async function openTwoOctaves(page: Page): Promise<void> {
  const half = (octave: number) => ({
    duration: { base: 'half' as const, dots: 0 as const },
    notes: [{ step: 'C' as const, alter: 0 as const, octave }],
  })
  const { score } = writeEvents(
    emptyScore({
      id: 'apart',
      title: 'Apart',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [half(4), half(6)],
  )
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'Apart.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(score)),
    })
  await page
    .getByRole('heading', { name: 'Apart', level: 1 })
    .waitFor({ state: 'attached' })
  await press(page, 'Commands')
  await page
    .getByRole('combobox', { name: 'Search commands' })
    .fill('piano keys')
  await page.getByRole('option', { name: 'Piano keys' }).tap()
  await page.locator('.entry-piano').waitFor()
}

test('the piano keys slide to the notes that sound while the score plays, and to the note at the cursor when it moves', async () => {
  const { page, errors } = await openApp()
  await openTwoOctaves(page)
  assert.equal((await keysInSight(page)).includes('C6'), false)
  await press(page, 'Play')
  await page.locator('.entry-piano [data-lit][data-midi="84"]').waitFor()
  assert.equal((await keysInSight(page)).includes('C6'), true)
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  // Slid away by hand, they come back for a next note of the same pitch.
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  await page.locator('.entry-piano').evaluate((keys) => {
    keys.scrollLeft = 0
  })
  assert.equal((await keysInSight(page)).includes('E4'), false)
  await press(page, 'Next note')
  assert.equal((await keysInSight(page)).includes('E4'), true)
  assert.deepEqual(errors, [])
})

test(
  'the piano keys do not slide from under a finger while the score plays',
  chromiumOnly('Only Chromium lets a test hold a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openTwoOctaves(page)
    const { x, y } = await pianoKey(page, 'E4')
    const start = await places(page)
    await press(page, 'Play')
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
    })
    await page.locator('.entry-piano [data-lit][data-midi="84"]').waitFor()
    assert.deepEqual(moved(start, await places(page)), [])
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    assert.deepEqual(errors, [])
  },
)

test('the piano keys stay put under a finger that presses the one at their edge', async () => {
  const { page, errors } = await openApp()
  await newScore(page, 'Edge')
  await press(page, 'Notes')
  // C5 is cut by the edge of the screen.
  assert.equal((await keysInSight(page)).includes('C5'), false)
  const start = await places(page)
  const key = page.getByRole('button', { name: 'C5', exact: true })
  const box = await key.boundingBox()
  assert.ok(box)
  await page.touchscreen.tap(box.x + 15, box.y + 20)
  await page.touchscreen.tap(box.x + 15, box.y + 20)
  assert.deepEqual((await stored(page, 'Edge')).slice(0, 2), [
    'C5 quarter',
    'C5 quarter',
  ])
  assert.deepEqual(moved(start, await places(page)), [])
  assert.deepEqual(errors, [])
})

test(
  'a finger that slides the piano keys writes nothing, and two that overlap write two notes',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await newScore(page, 'Fingers')
    await press(page, 'Notes')
    await swipeOn(page, '.entry-piano', { across: -150 })
    assert.equal((await keysInSight(page)).includes('C4'), false)
    assert.equal((await keysInSight(page)).includes('C5'), true)
    await press(page, 'Rest')
    const [c, e] = [await pianoKey(page, 'C5'), await pianoKey(page, 'E5')]
    const session = await page.context().newCDPSession(page)
    const send = (
      type: 'touchStart' | 'touchEnd',
      at: (Point & { id: number })[],
    ) => session.send('Input.dispatchTouchEvent', { type, touchPoints: at })
    await send('touchStart', [{ ...c, id: 0 }])
    await send('touchStart', [
      { ...c, id: 0 },
      { ...e, id: 1 },
    ])
    await send('touchEnd', [{ ...c, id: 0 }])
    await send('touchEnd', [])
    assert.deepEqual(await stored(page, 'Fingers'), [
      'rest quarter',
      'C5 quarter',
      'E5 quarter',
      'rest quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

for (const [width, height] of [
  [390, 664],
  [320, 568],
  [844, 390],
] as const) {
  test(`the note at the cursor is never behind the piano keys on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    await toMode(page, 'Notes')
    for (let count = 0; count < 24; count += 1) {
      await press(page, 'G4')
      const { cursor, room } = await page.evaluate(() => {
        const edges = (selector: string) => {
          const box = document.querySelector(selector)
          if (!box) throw new Error(`The page has no ${selector}`)
          const { top, bottom } = box.getBoundingClientRect()
          return { top, bottom }
        }
        return { cursor: edges('.overlay .cursor'), room: edges('.sheet') }
      })
      assert.ok(
        cursor.top >= room.top && cursor.bottom <= room.bottom,
        `note ${count}: ${JSON.stringify({ cursor, room })}`,
      )
    }
    assert.deepEqual(errors, [])
  })
}

for (const width of [390, 320]) {
  test(`at twice the browser’s text size nothing slides sideways on a phone ${width} wide, in any look or mode, and every button is still a finger wide`, async () => {
    for (const look of ['label', 'plain', 'treatise', 'riso']) {
      const context = await newContext({
        viewport: { width, height: 844 },
        hasTouch: true,
        isMobile: true,
      })
      const page = await context.newPage()
      await page.addInitScript(
        (chosen) => localStorage.setItem('gakufu.settings', chosen),
        JSON.stringify({ look }),
      )
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(address)
      await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
      // The setting is the browser's own, and what it gives the page is
      // letters of twice the size at its root, which a phone has at 87.5%.
      await page.addStyleTag({
        content: ':root:root { font-size: 175% !important }',
      })
      const isWhole = (popover: string) =>
        page
          .locator(`${popover} .popover-body`)
          .evaluate((body) => body.scrollWidth <= body.clientWidth)
      await press(page, 'Options')
      assert.equal(await isWhole('#options'), true, `Options in ${look}`)
      await assertUsable(page, `Options in ${look}`)
      await press(page, 'Close')
      await openSample(page, 'Ode to Joy')
      await assertUsable(page, `View in ${look}`)
      await press(page, 'This score')
      assert.equal(await isWhole('#this-score'), true, `This score in ${look}`)
      await assertUsable(page, `This score in ${look}`)
      await press(page, 'Close', 'Edit')
      for (const mode of [
        ...['Normal', 'Notes', 'Fingers'],
        ...['Lyrics', 'Chords', 'Measures'],
      ]) {
        await toMode(page, mode)
        await assertUsable(page, `${mode} in ${look}`)
      }
      assert.deepEqual(errors, [], look)
      await context.close()
    }
  })
}

// How high the score's room is, and the piano's black and white keys.
function roomInNotes(page: Page) {
  return page.evaluate(() => {
    const heightOf = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().height
    return {
      score: heightOf('.sheet'),
      black: heightOf('.entry-piano .black'),
      white: heightOf('.entry-piano .white'),
    }
  })
}

test('on a phone 320 by 568 the modes are in “More” and the piano keys a finger high, which leaves the score 223 pixels in Notes', async () => {
  const { page, errors } = await openApp(320, 568)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  assert.equal(await page.locator('.bar.edit .modes').isVisible(), false)
  await press(page, 'More')
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  assert.deepEqual(
    await list
      .getByRole('group', { name: 'Mode' })
      .getByRole('button')
      .allTextContents(),
    ['Normal', 'Notes', 'Fingers', 'Lyrics', 'Chords', 'Measures'],
  )
  await assertUsable(page, 'More, with the modes')
  await press(page, 'Notes')
  assert.equal(await list.isVisible(), false)
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  await assertUsable(page, 'Notes')
  assert.deepEqual(await roomInNotes(page), {
    score: 223,
    black: 44,
    white: 44,
  })
  assert.deepEqual(errors, [])
})

test('on a phone 390 by 664 the modes keep their row over the tools, and the score has 245 pixels in Notes', async () => {
  const { page, errors } = await openApp(390, 664)
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit', 'Notes')
  await press(page, 'More')
  const list = page.getByRole('dialog', { name: 'More', exact: true })
  assert.equal(await list.getByRole('group', { name: 'Mode' }).count(), 0)
  await press(page, 'Close')
  assert.deepEqual(await roomInNotes(page), {
    score: 245,
    black: 64,
    white: 48,
  })
  assert.deepEqual(errors, [])
})

test('on a phone the piano keys are asked for from the command list in any mode, and stay in Notes', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const keys = page.locator('.entry-piano button')
  const ask = async () => {
    await press(page, 'Commands')
    await page
      .getByRole('combobox', { name: 'Search commands' })
      .fill('piano keys')
    await page.getByRole('option', { name: 'Piano keys' }).tap()
  }
  await ask()
  await keys.first().waitFor()
  await page.locator('.entry-piano [data-midi="69"]').tap()
  await press(page, 'Edit')
  await keys.first().waitFor()
  await ask()
  assert.equal(await keys.count(), 0)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    ...['E4 quarter', 'E4 quarter', 'F4 quarter', 'G4 quarter'],
  ])

  await press(page, 'Notes')
  await keys.first().waitFor()
  await ask()
  await page
    .getByText('In Notes a touch screen keeps the piano keys.')
    .waitFor()
  assert.notEqual(await keys.count(), 0)
  assert.deepEqual(errors, [])
})

test("a recorder's piano keys are its own notes, and a guitar's give way to its neck", async () => {
  const { page, errors } = await openApp()
  await press(page, 'New score')
  await page.getByLabel('Title').fill('Whistle')
  await page.getByLabel('Instrument').selectOption('recorder')
  await press(page, 'Make a score', 'Notes')
  const keys = page.locator('.entry-piano button')
  assert.equal(await keys.first().getAttribute('aria-label'), 'C5')
  assert.equal(await keys.last().getAttribute('aria-label'), 'D7')
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  await openSample(page, 'Study in A minor')
  await press(page, 'Edit', 'Notes')
  assert.equal(await keys.first().getAttribute('aria-label'), 'E2')
  await press(page, 'Fingering')
  assert.equal(await keys.count(), 0)
  await page.locator('.pick', { hasText: 'String 4, fret 2' }).waitFor()
  await press(page, 'Fingering')
  assert.notEqual(await keys.count(), 0)
  assert.deepEqual(errors, [])
})

test("no look's status line is higher than another's on a phone, nor its controls smaller than a finger", async () => {
  for (const width of [390, 320]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Measures')
    const heights: (number | undefined)[] = []
    for (const look of ['label', 'plain', 'treatise', 'riso']) {
      await page.evaluate((chosen) => {
        localStorage.setItem(
          'gakufu.settings',
          JSON.stringify({ look: chosen }),
        )
        // As a choice made in another tab is heard.
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'gakufu.settings' }),
        )
      }, look)
      await page.locator(`:root[data-look=${look}]`).waitFor()
      await assertUsable(page, `${look} at ${width}`)
      heights.push((await page.locator('.status').boundingBox())?.height)
    }
    assert.equal(new Set(heights).size, 1, heights.join())
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('on the narrowest phone Options stands beside New score in every look, roomy and compact', async () => {
  for (const density of ['roomy', 'compact'] as const) {
    const { page, errors } = await openApp(320, 844, density)
    for (const look of ['Label', 'Plain', 'Treatise', 'Riso']) {
      await press(page, 'Options')
      await page.getByRole('radio', { name: look }).check()
      await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
      await press(page, 'Close')
      const [first, options] = await Promise.all(
        ['New score', 'Options'].map((name) =>
          page.getByRole('button', { name, exact: true }).boundingBox(),
        ),
      )
      assert.equal(options?.y, first?.y, `${look}, ${density}`)
    }
    assert.deepEqual(errors, [])
  }
})

test('with “Select” on, a tap on a second note takes every note from the first to it, and “Select” again ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
  await page.touchscreen.tap(first.x, first.y)
  const select = page.getByRole('button', { name: 'Select', exact: true })
  assert.equal(await select.getAttribute('aria-pressed'), 'false')
  await press(page, 'Select')
  assert.equal(await select.getAttribute('aria-pressed'), 'true')
  await page.touchscreen.tap(fourth.x, fourth.y)
  assert.equal(await selectedCount(page), 4)
  assert.deepEqual(
    await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
    ['Select', '4 notes'],
  )
  await page.getByText('Tap a note: all up to it. “Select” ends.').waitFor()
  // The button is within the screen, where a thumb reaches it.
  const box = await select.boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390)
  await press(page, 'Select')
  assert.equal(await selectedCount(page), 1)
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  assert.deepEqual(errors, [])
})

test(
  'with “Select” on, a finger drawn sideways goes on from what is selected, and two quick taps take the rest of the measure',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit', 'Select')
    const third = await notehead(page, 2)
    await page.touchscreen.tap(third.x, third.y)
    await page.touchscreen.tap(third.x, third.y)
    assert.equal(await selectedCount(page), 4)
    await swipe(page, { from: await notehead(page, 3), to: third })
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test('“One note” goes down a chord a note at a time, and the arrows under the score then move that note alone', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const shown = () =>
    page.locator('.status :is(.mode, .mode-detail)').allTextContents()
  const oneNote = page.getByRole('button', { name: 'One note', exact: true })
  // On the melody's note it waits for a chord, and says so.
  assert.equal(await oneNote.getAttribute('aria-disabled'), 'true')
  // The first four heads are the right hand's, and then come the chord's,
  // from the lowest. A tap on a head picks that note.
  const lowest = await notehead(page, 4)
  await page.touchscreen.tap(lowest.x, lowest.y)
  assert.deepEqual(await shown(), ['Normal · One note', 'C3, lowest of 3'])
  assert.equal(await oneNote.getAttribute('aria-pressed'), 'true')
  // Past the lowest it takes the whole chord, and then goes from the top.
  await press(page, 'One note')
  assert.deepEqual(await shown(), ['Normal'])
  await press(page, 'One note', 'One note')
  assert.deepEqual(await shown(), [
    'Normal · One note',
    'E3, 2 of 3 from the lowest',
  ])
  await press(page, 'Up a step')
  assert.deepEqual(await shown(), [
    'Normal · One note',
    'F3, 2 of 3 from the lowest',
  ])
  assert.deepEqual(errors, [])
})

test(
  'a finger that rests on a note selects from the selected note on to it',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Edit')
    const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
    await page.touchscreen.tap(first.x, first.y)
    assert.equal(await selectedCount(page), 1)
    const session = await page.context().newCDPSession(page)
    // The finger rests for 0.7 seconds, by the times the touch screen gives.
    const down = Date.now() / 1000
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [fourth],
      timestamp: down,
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
      timestamp: down + 0.7,
    })
    assert.equal(await selectedCount(page), 4)
    assert.deepEqual(
      await page.locator('.status :is(.mode, .mode-detail)').allTextContents(),
      ['Select', '4 notes'],
    )
    // Lifting the finger is no tap: the four stay selected and unchanged.
    assert.deepEqual(await stored(page, 'Ode to Joy'), [
      'E4 quarter',
      'E4 quarter',
      'F4 quarter',
      'G4 quarter',
    ])
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger that rests on a note and then scrolls selects nothing, and neither does one resting while viewing',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
    const session = await page.context().newCDPSession(page)
    // A touch at a time the touch screen gives, in seconds after the finger
    // came down.
    const down = Date.now() / 1000
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      after: number,
      by?: number,
    ) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: by === undefined ? [] : [{ ...fourth, y: fourth.y + by }],
        timestamp: down + after,
      })
    await page.touchscreen.tap(first.x, first.y)
    await touch('touchStart', 0, 0)
    await touch('touchEnd', 0.7)
    assert.equal(await selectedCount(page), 1)

    await press(page, 'Edit')
    await page.touchscreen.tap(first.x, first.y)
    await touch('touchStart', 1, 0)
    for (const by of [-20, -60, -100]) await touch('touchMove', 1.7, by)
    await touch('touchEnd', 1.7)
    assert.equal(await selectedCount(page), 1)
    assert.deepEqual(errors, [])
  },
)

test('Help says to drag a note only where a mouse can', async () => {
  const { page } = await openApp()
  await press(page, 'Help')
  await page.getByText('Change its pitch').waitFor()
  await page
    .getByText('Touch: “Select”, bar under the score, then tap')
    .waitFor()
  assert.equal(await page.getByText('drag it up or down').count(), 0)
})

test('the keys under the score copy the selected note and paste it over the next', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Edit')
  const third = await notehead(page, 2)
  await page.touchscreen.tap(third.x, third.y)
  await press(page, 'Copy', 'Next note', 'Paste')
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'F4 quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a change “This score” refuses while viewing has the Edit button beside it in the menu, which stays open for the change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await press(page, 'This score')
  const menu = page.getByRole('dialog', { name: 'This score' })
  const change = menu.getByRole('button', { name: 'Change to piano' })
  // A dimmed tool is still pressed, to be told why.
  await change.tap({ force: true })
  await menu.getByRole('status').getByText('Viewing. “Edit” to edit.').waitFor()
  const offer = menu.locator('.offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Edit')
  await assertUsable(page, 'This score, with what it refused')
  await offer.tap()
  assert.equal(await page.locator('.status .mode').textContent(), 'Normal')
  assert.equal(await menu.isVisible(), true)
  assert.equal(await menu.getByRole('status').count(), 0)
  await change.tap()
  const { parts } = await savedScore(page, 'Jingle Bells')
  assert.equal(parts[0]?.instrument, 'piano')
  assert.deepEqual(errors, [])
})

test('Help, the menus, and the button a notice offers are named and large enough on a screen 360 wide', async () => {
  const { page, errors } = await openApp(360)
  await press(page, 'Help')
  await assertUsable(page, 'Help on the library')
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'Help')
  await page.getByRole('searchbox', { name: 'Search Help' }).fill('rest')
  await assertUsable(page, 'Help, searched')
  await press(page, 'Close', 'Edit')
  for (const menu of [
    ...['Measure', 'This score', 'Marks'],
    ...['Octave lines', 'Rests'],
  ]) {
    await press(page, menu)
    await assertUsable(page, menu)
    await press(page, 'Close')
  }
  // A tap on a rest says how a note is written there, and offers Notes.
  // Another note is tapped between, so the tap on the rest is no second tap.
  const [first, second] = [await notehead(page, 0), await notehead(page, 1)]
  await page.touchscreen.tap(second.x, second.y)
  await press(page, 'Delete')
  await page.touchscreen.tap(first.x, first.y)
  await page.touchscreen.tap(second.x, second.y)
  const offer = page.locator('.status .offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Notes')
  await assertUsable(page, 'A notice with its button')
  await offer.tap()
  assert.equal(await page.locator('.status .mode').textContent(), 'Notes')
  assert.deepEqual(errors, [])
})

test('on a phone a score with four things to check is walked down to none by taps', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_TO_CHECK)
  await page.locator('.systems svg').first().waitFor()
  const wayIn = page.locator('.bar.top .to-check')
  assert.equal(await wayIn.textContent(), '4 to check')
  assert.deepEqual(await troubles(page), [])
  await wayIn.tap()
  const list = page.getByLabel('To check')
  const lines = list.locator('.check-line')
  assert.equal(await lines.count(), 4)
  await page.getByRole('button', { name: SWITCH.Edit }).tap()

  // A tap on a mark on the page goes to it, and its line has the buttons.
  await page.locator('.overlay .check-mark', { hasText: 'short' }).tap()
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  await lines.first().tap()
  await list.getByRole('button', { name: 'Right as written' }).tap()
  await list.getByRole('button', { name: 'Right as written' }).tap()
  assert.equal(await wayIn.textContent(), '1 to check')
  await list.getByRole('button', { name: 'Leave as written' }).tap()
  await list.getByText('Nothing left to check.').waitFor()
  assert.equal(await wayIn.count(), 0)
  assert.equal(await page.locator('.overlay .check-tag').count(), 0)
  assert.deepEqual(errors, [])
})
