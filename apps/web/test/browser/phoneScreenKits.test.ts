// The app on a phone's screen: the kits a finger changes a score with, and
// what stays in reach beside them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { Locator } from 'playwright'
import { FOUR_ISSUES } from './fourIssues.ts'
import { keepPages, toLibrary } from './keptBook.ts'
import { drawnAtWidth } from './laidOut.ts'
import { printedPdf } from './madeBook.ts'
import { putBook, savedScore } from './savedScore.ts'
import {
  UPRIGHT,
  assertUsable,
  fingerOn,
  moved,
  newScore,
  newSong,
  notehead,
  openApp,
  openSample,
  change,
  modeNow,
  press,
  selectedCount,
  stored,
  swipe,
  troubles,
} from './phonePage.ts'
import {
  barsOnTheWay,
  checkMinuet,
  drawnPlaces,
  isInReach,
  namedBar,
  openMinuet,
  pianoKey,
} from './phoneScreenPage.ts'

test('on a phone the piano keys are asked for from the command list, are there while notes are written, and end that as they are closed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const keys = page.locator('.entry-piano button')
  const ask = async () => {
    await page.getByRole('combobox', { name: 'Search commands' }).fill('piano')
    await page.getByRole('option', { name: 'Piano', exact: true }).tap()
  }
  await press(page, 'Options', 'Commands')
  await ask()
  await keys.first().waitFor()
  await page.locator('.entry-piano [data-midi="69"]').tap()
  await change(page, 'Search')
  await ask()
  assert.equal(await keys.count(), 0)
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    ...['E4 quarter', 'E4 quarter', 'F4 quarter', 'G4 quarter'],
  ])

  await change(page, 'Piano keys')
  assert.notEqual(await keys.count(), 0)
  await page
    .getByRole('complementary', { name: 'Piano' })
    .getByRole('button', { name: 'Hide', exact: true })
    .tap()
  assert.equal(await keys.count(), 0)
  assert.equal(await modeNow(page), 'view')
  assert.deepEqual(errors, [])
})

test("a recorder's piano keys are its own notes, and a guitar's give way to its neck", async () => {
  const { page, errors } = await openApp()
  await press(page, 'New score')
  await page.getByLabel('Title').fill('Whistle')
  await page.getByLabel('Instrument').selectOption('recorder')
  await press(page, 'Make a score')
  await page.locator('.systems svg').first().waitFor()
  await change(page, 'Piano keys')
  const keys = page.locator('.entry-piano button')
  assert.equal(await keys.first().getAttribute('aria-label'), 'C5')
  assert.equal(await keys.last().getAttribute('aria-label'), 'D7')
  await press(page, 'Done')
  await page.getByRole('link', { name: 'Back to the library' }).tap()

  await openSample(page, 'Study in A minor')
  await change(page, 'Piano keys')
  assert.equal(await keys.first().getAttribute('aria-label'), 'E2')
  await press(page, 'Done', 'Fingering')
  await change(page, 'Piano keys')
  assert.equal(await keys.count(), 0)
  await page.locator('.pick', { hasText: 'String 4, fret 2' }).waitFor()
  assert.deepEqual(errors, [])
})

test("no look's kit is higher than another's on a phone, nor its controls smaller than a finger", async () => {
  for (const width of [390, 320]) {
    const { page, errors } = await openApp(width)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Whole measure')
    const heights: (number | undefined)[] = []
    for (const look of ['label', 'riso']) {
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
      heights.push((await page.locator('.cells').boundingBox())?.height)
    }
    assert.equal(new Set(heights).size, 1, heights.join())
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('on the narrowest phone Options stands at the top and New score at the foot, in one row with the other buttons, in every look', async () => {
  const { page, errors } = await openApp(320)
  for (const look of ['Label', 'Riso', 'Sheer']) {
    await press(page, 'Options')
    await page.getByRole('radio', { name: look }).check()
    await page.locator(`:root[data-look=${look.toLowerCase()}]`).waitFor()
    // Letters that come late would move what is pressed next.
    await page.evaluate(() => document.fonts.ready)
    await page.keyboard.press('Escape')
    const [options, first, ...rest] = await Promise.all(
      ['Options', 'New score', 'Import', 'Search', 'Tools'].map((name) =>
        page.getByRole('button', { name, exact: true }).boundingBox(),
      ),
    )
    assert.deepEqual([options?.y, first?.y], [6, 785], look)
    assert.deepEqual(
      rest.map((button) => button?.y),
      [785, 785, 785],
      look,
    )
  }
  assert.deepEqual(errors, [])
})

test('after “Select”, a tap on a second note takes every note from the first to it, and “Stop” ends it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
  await page.touchscreen.tap(first.x, first.y)
  await change(page, 'Select')
  await page.getByText('Tap a note: all up to it.').waitFor()
  await assertUsable(page, 'Selecting')
  await page.touchscreen.tap(fourth.x, fourth.y)
  assert.equal(await selectedCount(page), 4)
  await press(page, 'Stop')
  assert.equal(await selectedCount(page), 1)
  assert.equal(await modeNow(page), 'normal')
  assert.deepEqual(errors, [])
})

test(
  'after “Select”, a finger drawn sideways goes on from what is selected, and two quick taps take the rest of the measure',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page, 'Select')
    const third = await notehead(page, 2)
    await page.touchscreen.tap(third.x, third.y)
    await page.touchscreen.tap(third.x, third.y)
    assert.equal(await selectedCount(page), 4)
    await swipe(page, { from: await notehead(page, 3), to: third })
    assert.equal(await selectedCount(page), 3)
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger that rests on a note selects from the selected note on to it, and the browser’s long press opens no menu',
  chromiumOnly('Only Chromium lets a test rest a finger on the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await change(page)
    const [first, fourth] = [await notehead(page, 0), await notehead(page, 3)]
    await page.touchscreen.tap(first.x, first.y)
    assert.equal(await selectedCount(page), 1)
    const session = await page.context().newCDPSession(page)
    // The page notes when the browser asks for its menu, once the app has
    // had the event.
    const longPress = await page.evaluateHandle(() => {
      const seen: { menuKept?: boolean } = {}
      window.addEventListener('contextmenu', (event) => {
        seen.menuKept = event.defaultPrevented
      })
      return seen
    })
    // Chromium finds no long press in a touch that a test sends, only in one
    // it makes of the mouse, as its developer tools do on a phone's screen.
    await session.send('Emulation.setEmitTouchEventsForMouse', {
      enabled: true,
      configuration: 'mobile',
    })
    // It takes whole pixels alone.
    const finger = {
      x: Math.round(fourth.x),
      y: Math.round(fourth.y),
      button: 'left',
      clickCount: 1,
    } as const
    const down = session.send('Input.emulateTouchFromMouseEvent', {
      ...finger,
      type: 'mousePressed',
    })
    // The finger stays down for as long as the browser takes to call it a
    // long press, by its own timer.
    await page.waitForFunction((seen) => seen.menuKept !== undefined, longPress)
    await session.send('Input.emulateTouchFromMouseEvent', {
      ...finger,
      type: 'mouseReleased',
    })
    await down
    assert.equal(await longPress.evaluate((seen) => seen.menuKept), true)
    // The lift is on its way to the page still, and selects once it is there.
    await page.locator('.overlay .selected').nth(3).waitFor()
    assert.equal(await selectedCount(page), 4)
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

    await change(page)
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
  await press(page, 'Options', 'Help')
  await page.getByText('Change its pitch', { exact: true }).waitFor()
  await page
    .getByText('Touch: draw across them, or “+”, “Select”, then tap')
    .waitFor()
  assert.equal(await page.getByText('drag it up or down').count(), 0)
})

test('Help tells a finger the kit, “+”, or the search that has each thing, and no mode', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options', 'Help')
  const help = page.getByRole('dialog', { name: 'Help' })
  assert.equal(await help.getByText('Modes', { exact: true }).count(), 0)
  const search = help.getByRole('searchbox', { name: 'Search Help' })
  for (const [words, title, where] of [
    ['sharpen', 'Sharpen', 'after “Change” on a note'],
    ['tie', 'Tie', '“+” while changing'],
    ['no finger', 'No finger for this note', '“+”, after “Finger” in “+”'],
    ['first ending', 'First ending', '“+”, after “Whole measure” in “+”'],
    ['halve', 'Halve, rest after each', '“Search” in “+”'],
    ['fermata', 'Fermata', '“Marks” in “+”'],
    ['write notes', 'Piano keys', '“+” while changing'],
  ] as const) {
    await search.fill(words)
    const row = help
      .getByRole('listitem')
      .filter({ has: page.getByText(title, { exact: true }) })
      .first()
    assert.equal(await row.locator('.where').textContent(), where, title)
  }
  assert.deepEqual(errors, [])
})

test('“+” copies the selected note and pastes it over the next', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await change(page)
  const third = await notehead(page, 2)
  await page.touchscreen.tap(third.x, third.y)
  await change(page, 'Copy')
  const fourth = await notehead(page, 3)
  await page.touchscreen.tap(fourth.x, fourth.y)
  await change(page, 'Paste')
  assert.deepEqual(await stored(page, 'Ode to Joy'), [
    'E4 quarter',
    'E4 quarter',
    'F4 quarter',
    'F4 quarter',
  ])
  assert.deepEqual(errors, [])
})

test('a change “This score” refuses while viewing has the Change button beside it in the menu, which stays open for the change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  await press(page, 'Options')
  const menu = page.getByRole('dialog', { name: 'Options' })
  const change = menu.getByRole('button', { name: 'Piano', exact: true })
  // A dimmed tool is still pressed, to be told why.
  await change.tap({ force: true })
  await menu
    .getByRole('status')
    .getByText('Viewing. “Change” starts editing.')
    .waitFor()
  const offer = menu.locator('.offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Change')
  await assertUsable(page, 'This score, with what it refused')
  await offer.tap()
  assert.equal(await modeNow(page), 'normal')
  assert.equal(await menu.isVisible(), true)
  assert.equal(await menu.getByRole('status').count(), 0)
  await change.tap()
  const { parts } = await savedScore(page, 'Jingle Bells')
  assert.equal(parts[0]?.instrument, 'piano')
  assert.deepEqual(errors, [])
})

test('a title, a composer, and a recorder’s size refused while viewing are said so in Options, and set there after Change', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Jingle Bells')
  const menu = page.getByRole('dialog', { name: 'Options' })
  const refusal = menu.getByRole('status').getByText('Viewing.')
  const title = menu.getByRole('textbox', { name: 'Title' })
  const alto = menu.getByRole('button', { name: 'Alto' })
  await press(page, 'Options')
  // A dimmed answer is still pressed, to be told why.
  await alto.tap({ force: true })
  await refusal.waitFor()
  await press(page, 'Close', 'Options')
  await refusal.waitFor({ state: 'detached' })
  // Nor does the field look as if it could be typed in.
  const edge = () =>
    title.evaluate((field) => getComputedStyle(field).borderBottomColor)
  assert.equal(await edge(), 'rgba(0, 0, 0, 0)')
  await title.tap()
  await refusal.waitFor()
  await menu.locator('.offer').getByRole('button').tap()
  assert.notEqual(await edge(), 'rgba(0, 0, 0, 0)')
  await title.fill('Bells')
  await menu.getByRole('textbox', { name: 'Composer' }).fill('Pierpont')
  await alto.tap()
  const { composer, parts } = await savedScore(page, 'Bells')
  assert.equal(composer, 'Pierpont')
  assert.equal(parts[0]?.recorder?.size, 'alto')
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`“This score” has the speed and the tempo at the start, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await press(page, 'Options')
    const menu = page.getByRole('dialog', { name: 'Options' })
    await menu.getByRole('slider', { name: 'Speed' }).fill('0.7')
    await menu.getByText('Speed 70%').waitFor()
    await assertUsable(page, 'This score')
    const tempo = menu.getByRole('textbox', { name: 'Tempo' })
    await tempo.tap()
    await menu.locator('.offer').getByRole('button').tap()
    await tempo.fill('84')
    await tempo.press('Enter')
    const { measures } = await savedScore(page, 'Ode to Joy')
    assert.equal(measures[0]?.tempo, 84)
    assert.deepEqual(errors, [])
  })

  test(`a tap near a note's head in Notes selects it, for a key of the piano to write over, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Ode to Joy')
    await change(page, 'Piano keys')
    const { x, y } = await notehead(page, 1)
    await page.touchscreen.tap(x + 7, y + 7)
    assert.equal(await selectedCount(page), 1)
    const quarter = (note: string) => `${note} quarter`
    assert.deepEqual(
      await stored(page, 'Ode to Joy'),
      ['E4', 'E4', 'F4', 'G4'].map(quarter),
    )
    const { x: across, y: down } = await pianoKey(page, 'C5')
    await page.touchscreen.tap(across, down)
    assert.deepEqual(
      await stored(page, 'Ode to Joy'),
      ['E4', 'C5', 'F4', 'G4'].map(quarter),
    )
    assert.deepEqual(errors, [])
  })
}

test(
  'a finger anywhere on the row of the speed moves it by as far as the finger goes and never to where it came down, and a tap beside the knob is one step towards the tap',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp()
    await openSample(page, 'Ode to Joy')
    await press(page, 'Options')
    const menu = page.getByRole('dialog', { name: 'Options' })
    const slider = menu.getByRole('slider', { name: 'Speed' })
    const box = await slider.boundingBox()
    assert.ok(box)
    // How wide the slider is goes by the font's letters, so a way along it is
    // given for one of 184 pixels.
    const scale = box.width / 184
    const finger = await fingerOn(page)
    // On the name over the slider, far to the left of the knob at 100%.
    await finger.down({ x: box.x + 20, y: box.y - 12 })
    await finger.by(40 * scale, 0)
    await menu.getByText('Speed 120%').waitFor()
    // A finger that slips up or down goes on.
    await finger.by(-80 * scale, 3)
    await menu.getByText('Speed 70%').waitFor()
    await finger.up()
    const middle = box.y + box.height / 2
    await page.touchscreen.tap(box.x + box.width - 10, middle)
    await menu.getByText('Speed 75%').waitFor()
    await page.touchscreen.tap(box.x + 10, middle)
    await menu.getByText('Speed 70%').waitFor()
    // A tap on the knob, and one on the name, leave it.
    await page.touchscreen.tap(box.x + 50 * scale, middle)
    await page.touchscreen.tap(box.x + box.width - 10, box.y - 12)
    await page.touchscreen.tap(box.x + box.width - 10, middle)
    await menu.getByText('Speed 75%').waitFor()
    assert.deepEqual(errors, [])
  },
)

test('under a finger a press selects no words and flashes nothing grey, but where words are typed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options')
  const pressed = (shown: Locator) =>
    shown.first().evaluate((element) => {
      const style = getComputedStyle(element)
      return [
        style.userSelect,
        style.getPropertyValue('-webkit-tap-highlight-color'),
      ]
    })
  const none = ['none', 'rgba(0, 0, 0, 0)']
  for (const selector of ['.heading', '.speed', '#options button', 'a']) {
    assert.deepEqual(await pressed(page.locator(selector)), none, selector)
  }
  const tempo = page.getByRole('textbox', { name: 'Tempo' })
  assert.deepEqual(await pressed(tempo), ['text', 'rgba(0, 0, 0, 0)'])
  assert.deepEqual(errors, [])
})

test('Help, the menus, and the button a notice offers are named and large enough on a screen 360 wide', async () => {
  const { page, errors } = await openApp(360)
  await press(page, 'Options', 'Help')
  await assertUsable(page, 'Help on the library')
  await press(page, 'Close')
  await openSample(page, 'Ode to Joy')
  await press(page, 'Options')
  await assertUsable(page, 'This score')
  await press(page, 'Help')
  await page.getByRole('searchbox', { name: 'Search Help' }).fill('rest')
  await assertUsable(page, 'Help, searched')
  await press(page, 'Close')
  await change(page)
  for (const menu of ['Measure', 'Marks']) {
    await change(page, menu)
    await assertUsable(page, menu)
    await press(page, 'Close')
  }
  // A tap on a rest says how a note is written there, and offers the piano's keys.
  // Another note is tapped between, so the tap on the rest is no second tap.
  const [first, second] = [await notehead(page, 0), await notehead(page, 1)]
  await page.touchscreen.tap(second.x, second.y)
  await press(page, 'Delete')
  await page.touchscreen.tap(first.x, first.y)
  await page.touchscreen.tap(second.x, second.y)
  const offer = page.locator('.saying .offer').getByRole('button')
  assert.equal(await offer.textContent(), 'Piano keys')
  await assertUsable(page, 'A notice with its button')
  await offer.tap()
  assert.equal(await modeNow(page), 'notes')
  assert.deepEqual(errors, [])
})

test('on a phone a score with four issues is walked down to none by taps', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
  await page.locator('.systems svg').first().waitFor()
  const wayIn = page.locator('.bar.top .issue-count')
  assert.equal(await wayIn.textContent(), '4 issues')
  assert.deepEqual(await troubles(page), [])
  await wayIn.tap()
  const list = page.getByLabel('Issues', { exact: true })
  const lines = list.locator('.issue-line')
  assert.equal(await lines.count(), 4)

  // A tap on a mark on the page goes to it, and its line has the buttons.
  await page.locator('.overlay .issue-mark', { hasText: 'short' }).tap()
  assert.equal(await modeNow(page), 'view')
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  // That turned editing on, and Undo is in sight for it.
  assert.equal(await modeNow(page), 'normal')
  await press(page, 'Undo')
  assert.equal(await lines.count(), 4)
  await list.getByRole('button', { name: 'Fill with rests' }).tap()
  assert.equal(await lines.count(), 3)
  await lines.first().tap()
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  assert.equal(await lines.count(), 1)
  await list.getByRole('button', { name: 'Fine as written' }).tap()
  await list.getByText('No issues.').waitFor()
  await press(page, 'Done')
  assert.equal(await wayIn.count(), 0)
  assert.equal(await page.locator('.overlay .issue-tag').count(), 0)
  assert.deepEqual(errors, [])
})

for (const [width, height, hasRoom] of [
  [390, 844, false],
  [820, 1180, true],
] as const) {
  test(`“Issues” in “This score” says how many there are and opens the list, ${hasRoom ? 'with the original page beside it' : 'over the score alone'}, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openMinuet(page)
    const count = await page.locator('.bar.top .issue-count').textContent()
    const pages = page.getByRole('complementary', { name: 'Original pages' })
    await press(page, 'Options')
    await page.getByRole('checkbox', { name: 'Original pages' }).tap()
    await pages.waitFor({ state: 'detached' })
    await press(page, `Issues ${Number.parseInt(count ?? '')}`)
    await page.getByLabel('Issues', { exact: true }).waitFor()
    assert.equal(await page.locator('#options').isVisible(), false)
    assert.equal(await page.locator('.sheet').isVisible(), true)
    assert.equal(await pages.count(), hasRoom ? 1 : 0)
    await assertUsable(page, 'The list of issues')
    assert.deepEqual(errors, [])
  })
}

for (const [width, height, music] of [
  [390, 844, 370],
  [820, 1180, 390],
  [1180, 820, 560],
] as const) {
  test(`while a score read from a page is checked, its music is at least ${music} pixels wide with a whole line in sight, and the line being checked and its measure in the score and on the page are in reach, on a screen ${width} by ${height}`, async () => {
    const { page, errors } = await openApp(width, height)
    const list = await checkMinuet(page)
    const line = list.locator('.issue-line', { hasText: 'Measure 13,' })
    const inScore = page.locator('.overlay .issue-tag.current')
    const onPage = page.locator('.source-page .current')
    const original = list.getByRole('button', { name: 'Original' })
    await line.tap()
    await press(page, 'Change')
    // The piano keys leave the least room.
    for (const mode of ['normal', 'notes']) {
      if (mode === 'notes') await change(page, 'Piano keys')
      await drawnAtWidth(page)
      const drawn = await page.locator('.systems').boundingBox()
      assert.ok(drawn && drawn.width >= music, `${drawn?.width} in ${mode}`)
      // A line of a piano's music is 170 pixels high with its two staves.
      const room = await page.locator('.sheet').boundingBox()
      assert.ok(room && room.height >= 200, `${room?.height} high in ${mode}`)
      assert.equal(await isInReach(line), true, `the line in ${mode}`)
      assert.equal(await isInReach(inScore), true, `the score in ${mode}`)
      // Where the page is not in sight, one tap brings it.
      const isTurned = await original.isVisible()
      assert.equal(isTurned, width === 390)
      if (isTurned) await original.tap()
      assert.equal(await isInReach(onPage), true, `the page in ${mode}`)
      assert.equal(await isInReach(line), true, `the line by the page`)
      if (isTurned) await original.tap()
    }
    assert.deepEqual(await troubles(page), [])
    assert.deepEqual(errors, [])
  })
}

test('the measure on the page and the line being checked stay in reach when the list and the piano keys take room from them', async () => {
  const { page, errors } = await openApp(1180, 820)
  await openMinuet(page)
  // Measure 28 is low on the page, and in the last line of the list.
  await page.locator('.source-page > div').nth(28).tap()
  await page.locator('.issue-count').tap()
  await change(page, 'Piano keys')
  await drawnAtWidth(page)
  assert.equal(await isInReach(page.locator('.source-page .current')), true)
  const line = page.locator('.issues [aria-current] .issue-line')
  assert.equal(await isInReach(line), true)
  assert.deepEqual(errors, [])
})

test('on a phone “Original” puts the page in the score’s place and the score back where it was, and a tap on a measure of the page goes to it in the score', async () => {
  const { page, errors } = await openApp()
  const list = await checkMinuet(page)
  const original = list.getByRole('button', { name: 'Original' })
  const score = page.locator('.sheet')
  const pages = page.getByRole('complementary', { name: 'Original pages' })
  await list.locator('.issue-line', { hasText: 'Measure 13,' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  const before = await drawnPlaces(page)
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [false, true],
  )
  await original.tap()
  assert.equal(await original.getAttribute('aria-pressed'), 'false')
  assert.equal(await score.isVisible(), true)
  assert.deepEqual(moved(before, await drawnPlaces(page)), [])

  await original.tap()
  await page.locator('.source-page > div').nth(3).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.equal(
    await page
      .locator('.source-page > div')
      .nth(3)
      .evaluate((measure) => measure.matches('.current')),
    true,
  )

  // Without the list both are in sight, and it opens with the score.
  await original.tap()
  await list.getByRole('button', { name: 'Close' }).tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, true],
  )
  await page.locator('.issue-count').tap()
  assert.deepEqual(
    [await score.isVisible(), await pages.isVisible()],
    [true, false],
  )
  assert.deepEqual(errors, [])
})

for (const [width, height] of UPRIGHT) {
  test(`the fingering panel opens on its diagram, and a chord is looked up over it, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Jingle Bells')
    await press(page, 'Fingering')
    const [diagram, panel] = await Promise.all(
      ['.side svg >> nth=0', '.side'].map((part) =>
        page.locator(part).boundingBox(),
      ),
    )
    assert.ok(diagram && panel)
    assert.ok(diagram.y >= panel.y)
    assert.ok(diagram.y + diagram.height <= panel.y + panel.height + 1)
    await press(page, 'Dock and settings')
    await page.getByRole('menuitem', { name: 'Look up a chord' }).tap()
    await page.getByLabel('Name of the chord').fill('Am7')
    await page.getByRole('heading', { name: 'Am7', exact: true }).waitFor()
    await assertUsable(page, 'Look up a chord')
    assert.deepEqual(errors, [])
  })

  test(`all of a guitar’s neck and its shapes are in sight in the fingering panel, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await openSample(page, 'Study in A minor')
    await press(page, 'Fingering')
    await page.locator('.shapes [aria-current]').waitFor()
    const cutOff = await page
      .locator('.each-hand')
      .evaluate((box) => box.scrollHeight - box.clientHeight)
    assert.equal(cutOff, 0)
    assert.deepEqual(errors, [])
  })

  test(`a finger is offered no typed line, no option about keys, and no MIDI its browser can’t hear, until a key is pressed, ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await page.evaluate(() =>
      Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess'),
    )
    await openSample(page, 'Ode to Joy')
    const aboutKeys = async () => {
      await press(page, 'Options')
      await page.getByRole('tab', { name: 'Gakufu' }).tap()
      const shown = await page.getByText('Keys', { exact: true }).isVisible()
      await press(page, 'Close')
      await press(page, 'Options', 'Commands')
      const line = await page.getByText('Type a line').isVisible()
      await page.keyboard.press('Escape')
      return { shown, line }
    }
    assert.deepEqual(await aboutKeys(), { shown: false, line: false })
    await change(page, 'Play in')
    assert.deepEqual(
      await page.getByLabel('From').locator('option').allTextContents(),
      ['Microphone: Piano', 'Microphone: Whistle or sing'],
    )
    await press(page, 'Close', 'Done')
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await aboutKeys(), { shown: true, line: true })
    assert.deepEqual(errors, [])
  })
}

for (const [width, height] of UPRIGHT) {
  test(`whatever is opened, its bars stand from the first frame where they stay, on a screen ${width} wide`, async () => {
    const { page, errors } = await openApp(width, height)
    await toLibrary(page)
    await putBook(page, 'Studies', 2)
    await page.getByText('Studies', { exact: true }).tap()
    await newScore(page, 'No notes yet')
    await toLibrary(page)
    await newSong(page)
    await toLibrary(page)
    await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
    await page.locator('.systems svg').first().waitFor()
    await page.getByRole('button', { name: 'Close' }).tap()
    await toLibrary(page)
    await keepPages(page, printedPdf(1), 'Etude')
    await toLibrary(page)
    await press(page, 'New list')
    await page.getByLabel('Name of a new list').fill('Evening')
    await press(page, 'Make', 'Add Ode to Joy')
    const list = page.url()
    // It is read as it is stored.
    await press(page, 'Read')
    await page.locator('.list-bar').getByText('1 of 1').waitFor()

    // Notes are written on a phone with the music in the bar's room.
    const overWriting = width === 390 ? [] : ['bar top', 'tool way-back']
    for (const [name, bars] of [
      [/^Ode to Joy/, ['bar top', 'tool way-back']],
      [/^Four issues/, ['bar top', 'tool way-back']],
      [/^No. 1/, ['bar top', 'tool way-back', 'list-bar']],
      [/^No notes yet/, [...overWriting, 'side window', 'cells']],
      [/^Paper Kites/, ['bar top', 'tool way-back', 'bar song-tools']],
      [/^Etude/, ['bar top', 'tool way-back']],
    ] as const) {
      const [first, ...others] = await barsOnTheWay(page, name)
      assert.deepEqual(first?.map(namedBar), bars, String(name))
      assert.deepEqual(others, [], String(name))
    }
    const [first, ...others] = await barsOnTheWay(page, /^Ode to Joy/, list)
    assert.deepEqual(first?.map(namedBar), [
      'bar top',
      'tool way-back',
      'list-bar',
    ])
    assert.deepEqual(others, [])
    assert.deepEqual(errors, [])
  })
}
