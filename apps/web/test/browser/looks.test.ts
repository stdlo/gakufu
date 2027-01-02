// The looks, the colours, print, and the bars' buttons as they are drawn.

import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import type { BrowserContextOptions, Locator, Page } from 'playwright'
import type { Changelog } from '../../src/changelog.ts'
import type { Build, Ran } from '../../src/lastBuild.ts'
import { address, libraryListed, newContext } from './app.ts'
import { builtApp } from './builtApp.ts'
import {
  answer,
  dropFile,
  focusedName,
  openApp,
  openFrom,
  openOptions,
  openSample,
  popoversOpen,
  unfold,
  unfoldKeys,
} from './editorPage.ts'
import { coverEdges, notehead } from './phonePage.ts'
import { paste } from './songPage.ts'

test('an appearance option is applied at once and kept after a reload', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Options' }).click()
  await unfold(page, 'Colour and paper')
  await page.getByRole('radio', { name: 'Teal' }).check()
  await answer(page, 'Light or dark', 'Dark')
  const applied = () =>
    page.evaluate(() => ({
      look: document.documentElement.dataset.look,
      accent: document.documentElement.dataset.accent,
      dark: document.documentElement.hasAttribute('data-dark'),
      // The bars of a phone's browser go with the app's own.
      bars: document.querySelector<HTMLMetaElement>(
        'meta[name=theme-color]:not([media])',
      )?.content,
    }))
  const chosen = {
    look: 'label',
    accent: 'teal',
    dark: true,
    bars: '#0f0f0e',
  }
  assert.deepEqual(await applied(), chosen)
  await page.reload()
  await libraryListed(page)
  assert.deepEqual(await applied(), chosen)
  assert.deepEqual(errors, [])
})

// Every look, ground, paper, and colour the app can wear, each with what
// is under its line: a pair of colours that are too close to read, or two
// modes whose colours are too close to tell apart. The colours are those
// the stylesheets give, worked out by the browser. The score's sheet is
// dressed for itself, so a mode's cursor is measured there, on a sheet
// dressed as the app is and, in a dark app, on one left light.
function tooClose(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Each pair: what it is, the foreground, the ground, with what a
    // translucent ground lies over after a slash, the least ratio, and
    // the looks it is in, when not all.
    const pairs: [string, string, string, number, string[]?][] = [
      ['ink on paper', '--ink', '--paper', 4.5],
      ['ink on the bars', '--ink', '--chrome', 4.5],
      ['ink on the desk', '--ink', '--desk', 4.5],
      ['small print on paper', '--soft', '--paper', 4.5],
      ['small print on the bars', '--soft', '--chrome', 4.5],
      ['small print on the desk', '--soft', '--desk', 4.5],
      ['the colour on paper', '--accent', '--paper', 4.5],
      ['the colour on the bars', '--accent', '--chrome', 4.5],
      ['a problem on paper', '--warn', '--paper', 4.5],
      ['a problem on the bars', '--warn', '--chrome', 4.5],
      ['a problem on the desk', '--warn', '--desk', 4.5],
      ['a field’s edge on paper', '--field-edge', '--paper', 3],
      ['a field’s edge on the bars', '--field-edge', '--chrome', 3],
      ['a field’s edge on the desk', '--field-edge', '--desk', 3],
      ['the focus ring on the desk', '--accent', '--desk', 3],
      ['the focus ring on paper', '--accent', '--paper', 3],
      ['the focus ring on the bars', '--accent', '--chrome', 3],
      // What is pressed or chosen, and the primary button, as each look
      // shows them. The words on them and the focus ring inside them have
      // one colour.
      [
        'what is printed solid in the colour',
        '--on-pressed',
        '--accent-soft',
        4.5,
        ['label', 'material', 'sheer'],
      ],
      [
        'what is on the first ink',
        '--on-pressed',
        '--riso-first',
        4.5,
        ['riso'],
      ],
      ['ink on the second ink’s wash', '--ink', '--riso-wash', 4.5, ['riso']],
      [
        'words on the colour',
        '--on-accent',
        '--accent',
        4.5,
        ['label', 'material', 'sheer'],
      ],
      ['the round label’s print', '--paper', '--label-ground', 4.5, ['label']],
      // What opens over the page in Material, and its tonal buttons.
      ['ink on a sheet', '--ink', '--material-sheet', 4.5, ['material']],
      [
        'small print on a sheet',
        '--soft',
        '--material-sheet',
        4.5,
        ['material'],
      ],
      [
        'the colour on a sheet',
        '--accent',
        '--material-sheet',
        4.5,
        ['material'],
      ],
      ['a problem on a sheet', '--warn', '--material-sheet', 4.5, ['material']],
      [
        'a field’s edge on a sheet',
        '--field-edge',
        '--material-sheet',
        3,
        ['material'],
      ],
      ['ink on a tonal button', '--ink', '--material-tonal', 4.5, ['material']],
      [
        'the sign on the raised button',
        '--material-on-raised',
        '--material-raised',
        4.5,
        ['material'],
      ],
    ]
    const grounds: Record<string, boolean[]> = {
      label: [false, true],
      material: [false, true],
      riso: [false],
      sheer: [false, true],
    }
    const root = document.documentElement
    const editor = document.querySelector<HTMLElement>('.editor')
    if (!editor) throw new Error('No score is open')
    const sheet = editor.querySelector<HTMLElement>('.page')
    if (!sheet) throw new Error('The score has no sheet')
    const probe = editor.appendChild(document.createElement('div'))
    const onSheet = sheet.appendChild(document.createElement('div'))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('The browser has no canvas')
    type Colour = [number, number, number, number]
    // A colour as the browser works it out: red, green, blue, and how
    // much of it there is.
    const colour = (variable: string, at = probe): Colour => {
      at.style.color = `var(${variable})`
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(at).color
      context.fillRect(0, 0, 1, 1)
      const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(
        0,
        0,
        1,
        1,
      ).data
      return [red, green, blue, alpha / 255]
    }
    const laid = (name: string): Colour => {
      const [top = '', under] = name.split('/')
      const [red, green, blue, alpha] = colour(top)
      if (!under) return [red, green, blue, 1]
      const [r, g, b] = colour(under)
      const mix = (over: number, below: number) =>
        over * alpha + below * (1 - alpha)
      return [mix(red, r), mix(green, g), mix(blue, b), 1]
    }
    const linear = (value: number) =>
      value / 255 <= 0.04045
        ? value / 255 / 12.92
        : ((value / 255 + 0.055) / 1.055) ** 2.4
    const light = ([red, green, blue]: Colour) =>
      0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    const ratio = (one: Colour, other: Colour) => {
      const [more = 0, less = 0] = [light(one), light(other)].toSorted(
        (a, b) => b - a,
      )
      return (more + 0.05) / (less + 0.05)
    }
    // Where a colour is in Oklab, in which equal distances look equal.
    const oklab = ([red, green, blue]: Colour) => {
      const [r, g, b] = [linear(red), linear(green), linear(blue)]
      const l = Math.cbrt(
        0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
      )
      const m = Math.cbrt(
        0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
      )
      const s = Math.cbrt(
        0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
      )
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ]
    }
    const apart = (one: Colour, other: Colour) => {
      const [a, b] = [oklab(one), oklab(other)]
      return Math.hypot(...a.map((value, axis) => value - (b[axis] ?? 0)))
    }
    const found: string[] = []
    for (const [look, darks] of Object.entries(grounds)) {
      for (const dark of darks) {
        for (const paper of ['white', 'cream', 'grey']) {
          for (const accent of [
            ...['vermilion', 'amber', 'teal'],
            ...['blue', 'violet', 'rose'],
          ]) {
            root.dataset.look = look
            root.toggleAttribute('data-dark', dark)
            root.dataset.paper = paper
            root.dataset.accent = accent
            sheet.dataset.look = look
            sheet.dataset.paper = paper
            sheet.dataset.accent = accent
            const worn = `${look}, ${dark ? 'dark' : 'light'}, ${paper}, ${accent}`
            for (const [name, over, under, least, looks] of pairs) {
              if (looks && !looks.includes(look)) continue
              const is = ratio(laid(over), laid(under))
              if (is < least) found.push(`${worn}: ${name} is ${is.toFixed(2)}`)
            }
            // A problem and a notice stand in one place on the status line.
            const fromNotice = apart(colour('--warn'), colour('--accent'))
            if (look === 'riso' && fromNotice < 0.1) {
              found.push(
                `${worn}: a problem and a notice are ${fromNotice.toFixed(3)} apart`,
              )
            }
            const modes = [
              ...['view', 'normal', 'notes', 'fingers'],
              ...['lyrics', 'chords', 'measures'],
            ].map((mode) => {
              editor.dataset.mode = mode
              const block = colour('--mode')
              const word = ratio(colour('--on-accent'), block)
              if (word < 4.5)
                found.push(`${worn}: ${mode}’s word is ${word.toFixed(2)}`)
              for (const darkSheet of dark ? [true, false] : [false]) {
                sheet.toggleAttribute('data-dark', darkSheet)
                const cursor = ratio(
                  colour('--mode', onSheet),
                  colour('--paper', onSheet),
                )
                if (cursor < 3) {
                  const where = darkSheet === dark ? '' : ' on a light score'
                  found.push(
                    `${worn}: ${mode}’s cursor${where} is ${cursor.toFixed(2)}`,
                  )
                }
              }
              return { mode, block }
            })
            for (const [index, one] of modes.entries()) {
              for (const other of modes.slice(index + 1)) {
                const far = apart(one.block, other.block)
                if (far < 0.06) {
                  found.push(
                    `${worn}: ${one.mode} and ${other.mode} are ${far.toFixed(3)} apart`,
                  )
                }
              }
            }
          }
        }
      }
    }
    return found
  })
}

test('in every look, on every ground, paper, and colour, words read and the modes are told apart', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // Options has a picture of each look, and so every look's stylesheet.
  await openOptions(page)
  for (const look of ['label', 'material', 'riso', 'sheer']) {
    await page.locator(`.miniature[data-look=${look}] .mini-bar`).waitFor()
  }
  assert.deepEqual(await tooClose(page), [])
  assert.deepEqual(errors, [])
})

const LOOKS = ['label', 'material', 'riso', 'sheer']

// The app with some settings chosen before it opens.
async function openWith(
  settings: Record<string, string>,
  options: BrowserContextOptions = {},
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext(options)
  const page = await context.newPage()
  await page.addInitScript(
    (chosen) => localStorage.setItem('gakufu.settings', chosen),
    JSON.stringify(settings),
  )
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return { page, errors }
}

// The ring round what the keyboard is on, or round the choice it is on,
// and a colour of the look as the browser works it out.
function ringShown(page: Page, variable: string) {
  return page.evaluate((name) => {
    const focused = document.activeElement
    const ringed = focused?.closest('.pictures > label') ?? focused
    if (!ringed) throw new Error('The keyboard is on nothing')
    const { outlineStyle, outlineWidth, outlineColor } =
      getComputedStyle(ringed)
    // Beside what is ringed, since a box to tick holds nothing.
    const probe = document.createElement('i')
    ringed.after(probe)
    probe.style.color = `var(${name})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return {
      isDrawn: outlineStyle === 'solid' && outlineWidth === '2px',
      isInColour: outlineColor === color,
    }
  }, variable)
}

// Opens a popover from its button with the keyboard, which is when what the
// keyboard is on has a ring.
async function openWithKeys(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name, exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name }).waitFor()
  // Its button looks pressed a moment after it is open.
  await page
    .getByRole('button', { name, exact: true, expanded: true })
    .waitFor()
}

test('in every look the keyboard has a ring on each setting of Options, and inside a pressed button', async () => {
  const ring = { isDrawn: true, isInColour: true }
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openWithKeys(page, 'Options')
    // The ring is for the keyboard, so a key is the last thing pressed.
    await page.keyboard.press('Shift')
    await unfold(page, 'Colour and paper')
    const options = page.locator('#options')
    // A choice of pictures, a switch, and a row that unfolds.
    for (const [setting, control] of [
      ['Look', options.locator('input[name=look]:checked')],
      ['Colour', options.locator('[data-setting=accent] input:checked')],
      ['Measure numbers', options.getByRole('switch').first()],
      ['Keys', options.locator('summary').filter({ hasText: 'Keys' })],
    ] as const) {
      await page.keyboard.press('Shift')
      await control.focus()
      assert.deepEqual(await ringShown(page, '--accent'), ring, setting)
    }
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Tools', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Chords' }).click()
    const pressed = page.getByRole('button', { name: 'Chords', exact: true })
    // The ring is for the keyboard, so a key is the last thing pressed.
    await page.keyboard.press('Shift')
    await pressed.focus()
    assert.deepEqual(await ringShown(page, '--on-pressed'), ring, look)
    await page.getByRole('link', { name: 'Back' }).click()
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('n')
    const mode = page.getByRole('button', { name: 'Notes', exact: true })
    await page.keyboard.press('Shift')
    await mode.focus()
    assert.deepEqual(await ringShown(page, '--on-pressed'), ring, look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

// Presses a choice of Options in its middle, and says what was more than a
// pixel from its place in any frame until the page wears what is chosen.
async function movedByPress(
  page: Page,
  choice: Locator,
  isTouched: boolean,
): Promise<string[]> {
  const watch = await choice.evaluateHandle((control) => {
    const panel = control.closest('.popover')
    const body = control.closest('.part')
    if (!panel || !body) throw new Error('The choice is not in a popover')
    const places = () => {
      const box = panel.getBoundingClientRect()
      const pressed = control.getBoundingClientRect()
      return new Map([
        ['panel’s left', box.left],
        ['panel’s right', box.right],
        ['panel’s top', box.top],
        ['panel’s bottom', box.bottom],
        ['scroll place', body.scrollTop],
        ['control’s left', pressed.left],
        ['control’s right', pressed.right],
        ['control’s top', pressed.top],
        ['control’s bottom', pressed.bottom],
      ])
    }
    control.scrollIntoView({ block: 'nearest' })
    const start = places()
    const moved = new Set<string>()
    let isOver = false
    const look = () => {
      for (const [what, place] of places()) {
        if (Math.abs(place - (start.get(what) ?? NaN)) > 1) moved.add(what)
      }
      if (!isOver) requestAnimationFrame(look)
    }
    look()
    const end = () => {
      look()
      isOver = true
      return [...moved]
    }
    const { left, right, top, bottom } = control.getBoundingClientRect()
    return { x: (left + right) / 2, y: (top + bottom) / 2, end }
  })
  const { x, y } = await watch.evaluate((at) => ({ x: at.x, y: at.y }))
  await (isTouched ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  return watch.evaluate(async ({ end }) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const chosen = document.querySelector<HTMLElement>(
      '#options input:checked ~ .miniature',
    )
    const root = document.documentElement
    while (root.dataset.look !== chosen?.dataset.look) await frame()
    await frame()
    return end()
  })
}

for (const [screen, options] of Object.entries({
  'a phone': {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  },
  'a tablet': {
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    isMobile: true,
  },
  // Options is longer than this one is high, and scrolls.
  'a low window': { viewport: { width: 1440, height: 600 } },
})) {
  test(`on ${screen}, no choice in Options moves the panel, its scroll place, or what is pressed, in any look`, async () => {
    const { page, errors } = await openWith({ theme: 'light' }, options)
    // By what presses the choices too, since all of it grows for a finger.
    const opener = page.getByRole('button', { name: 'Options' })
    await ('hasTouch' in options ? opener.tap() : opener.click())
    const panel = page.locator('#options')
    await panel.locator('.miniature[data-look=riso] .mini-bar').waitFor()
    const moves: string[] = []
    let worn = ''
    const press = async (choice: Locator) => {
      const moved = await movedByPress(page, choice, 'hasTouch' in options)
      const name = await choice.textContent()
      moves.push(...moved.map((what) => `${worn}, ${name}: ${what}`))
    }
    const named = (name: string) =>
      panel.locator('label').filter({ hasText: new RegExp(`^${name}$`) })
    // Riso, which is not dark, is pressed whole and then simple.
    for (const [look, ...prints] of [
      ['Label', 'Dark'],
      ['Riso', 'Riso', 'Simpler print'],
    ] as const) {
      await press(named(look))
      for (const print of prints) {
        worn = `${look}, ${print}`
        await press(named(print))
        for (const setting of await panel
          .locator('fieldset')
          .filter({ visible: true })
          .all()) {
          const choices = setting.locator('label').filter({ visible: true })
          const [chosen] = await choices
            .filter({ has: page.locator('input[type=radio]:checked') })
            .allTextContents()
          const names = await choices.allTextContents()
          for (const name of names.filter((other) => other !== chosen)) {
            await press(named(name))
          }
          if (chosen) await press(named(chosen))
        }
      }
    }
    assert.deepEqual(moves, [])
    assert.deepEqual(errors, [])
  })
}

test('with forced colours, what is pressed, chosen, and focused differs from what is not', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith(
      { look },
      { forcedColors: 'active', viewport: { width: 1440, height: 900 } },
    )
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    const ground = (name: string) =>
      page
        .getByRole('button', { name, exact: true })
        .evaluate((button) => getComputedStyle(button).backgroundColor)
    for (const [on, off] of [
      ['Edit', 'Repeat'],
      ['Edit', 'Notes'],
    ] as const) {
      assert.notEqual(await ground(on), await ground(off), `${look}: ${on}`)
    }
    await openWithKeys(page, 'Options')
    // The button is told that its popover opened a moment after it shows.
    await page
      .getByRole('button', { name: 'Options', exact: true, expanded: true })
      .waitFor()
    assert.equal(await ground('Options'), await ground('Edit'), look)
    const groundOf = (name: string) =>
      page
        .getByRole('tab', { name })
        .evaluate((tab) => getComputedStyle(tab).backgroundColor)
    assert.equal(await groundOf('This score'), await ground('Edit'), look)
    assert.notEqual(await groundOf('Gakufu'), await ground('Edit'), look)
    await page.keyboard.press('ArrowRight')
    // Past the cross, into the part.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    const outlineOf = (selector: string) =>
      page
        .locator(`#options ${selector}`)
        .first()
        .evaluate((one) => {
          const { outlineStyle, outlineWidth } = getComputedStyle(one)
          return outlineStyle === 'solid' ? outlineWidth : '0px'
        })
    for (const setting of ['look', 'accent']) {
      const choice = `[data-setting=${setting}] input`
      assert.equal(await outlineOf(`${choice}:checked + .name + *`), '3px')
      assert.notEqual(
        await outlineOf(`${choice}:not(:checked) + .name + *`),
        '3px',
      )
    }
    assert.equal(await outlineOf('label:has(input:focus-visible)'), '3px')
    // An answer of a joined choice is told by its ground.
    const sizeGround = (state: string) =>
      page
        .locator(`#options [data-setting=scoreSize] input${state} + span`)
        .first()
        .evaluate((answer) => getComputedStyle(answer).backgroundColor)
    assert.notEqual(
      await sizeGround(':checked'),
      await sizeGround(':not(:checked)'),
      look,
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('with forced colours and a theme chosen against the system’s, the score’s title is in the look’s ink and a fingering is drawn on the look’s ground', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith(
      { look, theme: 'light' },
      { forcedColors: 'active', colorScheme: 'dark' },
    )
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    await page.keyboard.press('p')
    await page.locator('.side svg').first().waitFor()
    const shown = await page.evaluate(() => {
      const sheet = document.querySelector('.page')
      const title = document.querySelector('.heading h2')
      const drawing = document.querySelector('.side svg')
      if (!sheet || !title || !drawing) throw new Error('No score is open')
      // The sheet keeps the look's colours, so a colour of the look is
      // worked out there as the look gives it.
      const probe = sheet.appendChild(document.createElement('i'))
      const ofTheLook = (name: string) => {
        probe.style.color = `var(${name})`
        return getComputedStyle(probe).color
      }
      const colours = {
        titleIsInInk: getComputedStyle(title).color === ofTheLook('--ink'),
        drawingIsOnChrome:
          getComputedStyle(drawing).backgroundColor === ofTheLook('--chrome'),
      }
      probe.remove()
      return colours
    })
    assert.deepEqual(
      shown,
      { titleIsInInk: true, drawingIsOnChrome: true },
      look,
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in every look, light, dark, and with forced colours, a strum pattern that plays keeps its ink, and the step that sounds has a frame', async () => {
  const song = {
    id: '',
    schemaVersion: 1,
    title: 'Small Hours',
    strums: [
      {
        part: 'Verse',
        tempo: 72,
        division: 8,
        strokes: ['down', 'up', 'down', 'ring'],
      },
    ],
    sections: [{ lines: [{ kind: 'words', text: 'la', chords: [] }] }],
  }
  for (const look of LOOKS) {
    for (const options of [
      { colorScheme: 'light' },
      { colorScheme: 'dark' },
      { forcedColors: 'active' },
    ] satisfies BrowserContextOptions[]) {
      const { page, errors } = await openWith({ look }, options)
      await page
        .locator('input[type=file]')
        .first()
        .setInputFiles({
          name: 'Small Hours.gakufu',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify({ format: 'gakufu-song', song })),
        })
      const pattern = page
        .getByRole('list', { name: 'Strum patterns' })
        .getByRole('button')
      // The inks and the ground of each step, and the frame round it.
      const steps = () =>
        pattern.locator('.step').evaluateAll((all) =>
          all.map((step) => {
            const { backgroundColor, outlineStyle } = getComputedStyle(step)
            const button = step.closest('button') ?? step
            return {
              inks: [...step.children].map(
                (part) => getComputedStyle(part).color,
              ),
              grounds: [
                backgroundColor,
                getComputedStyle(button).backgroundColor,
              ],
              frame: outlineStyle,
            }
          }),
        )
      await pattern.waitFor()
      const still = await steps()
      await pattern.click()
      await pattern.locator('.step[data-sounds]').waitFor()
      const playing = await steps()
      const worn = `${look}, ${JSON.stringify(options)}`
      const sounding = playing.find(({ frame }) => frame === 'solid')
      assert.ok(sounding, worn)
      assert.notEqual(sounding.inks[0], sounding.grounds[0], worn)
      const others = (steps: typeof playing) =>
        steps.filter((_, index) => playing[index] !== sounding)
      assert.deepEqual(others(playing), others(still), worn)
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
})

// How many elements the browser works the style out for anew from a key to
// the second frame after it, by which the page has shown what the key did.
async function restyledAt(page: Page, key: string): Promise<number> {
  const browser = page.context().browser()
  if (!browser) throw new Error('No browser')
  await browser.startTracing(page, { categories: ['devtools.timeline'] })
  await page.keyboard.press(key)
  for (const _ of [1, 2]) {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    )
  }
  const { traceEvents } = JSON.parse(String(await browser.stopTracing())) as {
    traceEvents: { name: string; args?: { elementCount?: number } }[]
  }
  return traceEvents
    .filter(({ name }) => name === 'UpdateLayoutTree')
    .reduce((sum, { args }) => sum + (args?.elementCount ?? 0), 0)
}

// A rule that tells an element by what is in it, with `:has()`, and styles
// something under or beside that element, or stands on the root, the body, or
// the editor, has the browser go through the page again at every change in
// it. It is counted and not timed, so that a busy machine changes nothing: a
// move restyles the one mark on the note, and a pitch change the line that is
// drawn again, its drawing, and the mark. When a count here grows, say what
// the rule looks for with a class or an attribute set where it changes.
test(
  'in every look, on a phone and a computer, a move of the selection restyles only its mark and a pitch change only the line drawn again',
  chromiumOnly('Only Chromium tells a test what it restyled'),
  async () => {
    const phone = {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    }
    for (const look of LOOKS) {
      for (const screen of [phone, {}]) {
        const { page, errors } = await openWith({ look }, screen)
        await openSample(page, 'Ode to Joy')
        await page.keyboard.press('e')
        // The first of each draws what the later ones only move.
        await restyledAt(page, 'ArrowRight')
        await restyledAt(page, 'ArrowUp')
        const moved = await restyledAt(page, 'ArrowRight')
        const changed = await restyledAt(page, 'ArrowDown')
        const line = await page
          .locator('.systems .system')
          .first()
          .locator('svg, svg *')
          .count()
        const where = `${look}, ${'viewport' in screen ? 'phone' : 'computer'}`
        assert.equal(moved, 1, `a move, ${where}`)
        assert.equal(changed, line + 2, `a pitch change, ${where}`)
        assert.deepEqual(errors, [])
        await page.context().close()
      }
    }
  },
)

test('in every look a lyric is typed on paper, in a box edged in the colour of the mode', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    await page.keyboard.press('w')
    await page.getByLabel('Lyric, verse 1').waitFor()
    const { ground, paper, edge, mode } = await page.evaluate(() => {
      const box = document.querySelector('.text-entry')
      const sheet = document.querySelector('.page')
      const word = document.querySelector('.status .mode')
      if (!box || !sheet || !word) throw new Error('Nothing is typed in')
      return {
        ground: getComputedStyle(box).backgroundColor,
        paper: getComputedStyle(sheet).backgroundColor,
        edge: getComputedStyle(box).borderTopColor,
        mode: getComputedStyle(word).backgroundColor,
      }
    })
    assert.deepEqual([ground, edge], [paper, mode], look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in every look what is said on the status line is a sentence in ordinary letters', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('ArrowUp')
    const notice = page.locator('.status .notice')
    // The text as it is drawn, with its capitals.
    assert.equal(await notice.innerText(), 'Viewing. E to edit.')
    assert.deepEqual(
      await notice.evaluate((said) => {
        const page = document.documentElement
        const [own, all] = [getComputedStyle(said), getComputedStyle(page)]
        return [own.fontSize, own.fontFamily, own.letterSpacing].map(
          (value, index) =>
            value === [all.fontSize, all.fontFamily, all.letterSpacing][index],
        )
      }),
      [true, true, true],
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('in Riso a press moves the buttons printed out of register, and no tool of a bar nor a dimmed one', async () => {
  const { page, errors } = await openWith(
    { look: 'riso' },
    { viewport: { width: 1440, height: 900 } },
  )
  // How far a button has moved while it is held down.
  const moved = async (button: Locator) => {
    await button.hover({ force: true })
    await page.mouse.down()
    const translate = await button.evaluate(
      (held) => getComputedStyle(held).translate,
    )
    await page.mouse.move(0, 0)
    await page.mouse.up()
    return translate !== 'none'
  }
  const named = (name: string) =>
    page.getByRole('button', { name, exact: true })
  assert.equal(await moved(named('Options')), true)
  await named('More for Ode to Joy').click()
  assert.equal(await moved(page.getByRole('menuitem').first()), false)
  await page.keyboard.press('Escape')
  await openSample(page, 'Ode to Joy')
  assert.equal(await moved(named('Edit')), false)
  assert.equal(await moved(named('Find')), false)
  await openFrom(page, 'Options')
  assert.equal(await moved(named('Share a link')), true)
  // Dimmed while viewing.
  assert.equal(await moved(named('Guitar')), false)
  assert.deepEqual(errors, [])
})

test('a look that cannot be fetched is said, with the app in the first look, light or dark as chosen', async () => {
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ look: 'riso', theme: 'dark' }),
    ),
  )
  await page.route('**/riso-*.css', (route) => route.abort())
  await page.goto(address)
  await page
    .getByRole('status')
    .getByText('The Riso look didn’t load.')
    .waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'label',
      pointer: 'mouse',
      keys: '',
      dark: '',
      accent: 'vermilion',
      paper: 'white',
    },
  )
})

test('a font that never arrives does not keep the app from opening', async () => {
  const context = await newContext()
  const page = await context.newPage()
  await page.addInitScript(() =>
    localStorage.setItem('gakufu.settings', '{"look":"riso"}'),
  )
  // The font itself, and not the module that says where it is.
  await page.route(/bricolage-grotesque-latin-[^?]*\.woff2$/, () => undefined)
  await page.goto(address, {
    waitUntil: 'commit',
  })
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.locator(':root[data-look=riso]').waitFor()
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('the round label covers nothing and makes no page wider, from a tablet up, in every look', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    for (const width of [600, 768, 1024, 1180, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.deepEqual(
        await page.evaluate(() => {
          const label = document.querySelector('.column > .sticker')
          if (!label?.checkVisibility()) throw new Error('There is no label')
          const box = label.getBoundingClientRect()
          const others = document.querySelectorAll(
            '.library > header > *, .library .rows > li, .at-risk',
          )
          return {
            covers: [...others].filter((other) => {
              const { left, right, top, bottom } = other.getBoundingClientRect()
              return (
                left < box.right &&
                right > box.left &&
                top < box.bottom &&
                bottom > box.top
              )
            }).length,
            isWhole:
              box.left >= 0 &&
              box.right <= document.documentElement.clientWidth,
            slides:
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth,
          }
        }),
        { covers: 0, isWhole: true, slides: false },
        `${look} at ${width}`,
      )
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('the build’s date is whole on the small round label where it is longest, in every look', async () => {
  // Of the languages a browser has, Bulgarian writes the widest.
  const longest = '30.12.26 г.'
  const looks = [
    ...LOOKS.map((look) => ({ look })),
    { look: 'riso', riso: 'simple' },
  ]
  for (const settings of looks) {
    const { page, errors } = await openWith(settings, {
      locale: 'bg-BG',
      viewport: { width: 390, height: 844 },
    })
    await page.locator(`:root[data-look=${settings.look}]`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.getByRole('button', { name: 'Options' }).click()
    const date = page.locator('#options .sticker time')
    assert.match(await date.innerText(), /^\d{1,2}\.\d{1,2}\.\d\d г\.$/i)
    const { width, reach } = await date.evaluate((time, text) => {
      time.textContent = text
      const label = time.closest('.sticker')
      if (!label) throw new Error('There is no label')
      const disc = label.getBoundingClientRect()
      const print = document.createRange()
      print.selectNodeContents(time)
      const { left, right, top, bottom } = print.getBoundingClientRect()
      const across = Math.max(
        disc.x + disc.width / 2 - left,
        right - disc.x - disc.width / 2,
      )
      const down = Math.max(
        disc.y + disc.height / 2 - top,
        bottom - disc.y - disc.height / 2,
      )
      return { width: disc.width, reach: Math.hypot(across, down) }
    }, longest)
    const worn = Object.values(settings).join(' ')
    assert.equal(width, 92, worn)
    assert.ok(reach <= 46, `${worn} reaches ${reach}`)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('the round label keeps its ground under the pointer, in every look', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    const print = page.locator('.column > .sticker button')
    await print.hover()
    assert.equal(
      await print.evaluate(
        (button) => getComputedStyle(button).backgroundColor,
      ),
      'rgba(0, 0, 0, 0)',
      look,
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
})

// The rows of the library's header: what stands in each, from the left, and
// where, with whether any two things in a row touch or the page slides.
function headerRows(page: Page) {
  return page.evaluate(() => {
    const rows = new Map<number, { name: string; box: DOMRect }[]>()
    for (const child of document.querySelectorAll<HTMLElement>(
      '.library > header > :not([hidden])',
    )) {
      const box = child.getBoundingClientRect()
      // The name is cut to one dot, which only a screen reader reads.
      if (box.width <= 1) continue
      const row = Math.round(box.top + box.height / 2)
      const name =
        child.querySelector('input')?.placeholder ??
        child.getAttribute('aria-label') ??
        child.textContent
      rows.set(row, [...(rows.get(row) ?? []), { name, box }])
    }
    const inOrder = [...rows.entries()]
      .toSorted(([one], [other]) => one - other)
      .map(([, row]) => row.toSorted((one, other) => one.box.x - other.box.x))
    return {
      rows: inOrder.map((row) => row.map(({ name }) => name)),
      places: inOrder.flat().map(({ box }) => [box.x, box.y, box.width]),
      touching: inOrder.some((row) =>
        row.some(
          ({ box }, index) =>
            (row[index + 1]?.box.left ?? Infinity) < box.right + 1,
        ),
      ),
      slides:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }
  })
}

// Resolves once the buttons of the row have given up what words it has no room
// for, which is done at the frame after its width has changed.
function fitted(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      }),
  )
}

// The buttons of the library's header that show a word beside their sign.
function wordedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '.library > header > button, .library > header > .menu > button',
      ),
    ]
      .filter((button) => {
        const word = button.querySelector('span')?.getBoundingClientRect()
        return word !== undefined && word.width > 1 && word.height > 1
      })
      .map((button) => button.textContent),
  )
}

test('the top of the library is one row with no name on it, on a phone with a button in place of the search and only New in words, and nothing in it touches, in every look', async () => {
  const wide = [['Search', 'New', 'Import', 'Tools', 'Help', 'Options']]
  const phone = [['New', 'Import', 'Search', 'Tools', 'Options']]
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await page.locator(`:root[data-look=${look}]`).waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 560, 561, 768, 821, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await fitted(page)
      const worn = `${look} at ${width}`
      const header = await headerRows(page)
      assert.deepEqual(header.rows, width > 560 ? wide : phone, worn)
      assert.deepEqual(
        { touching: header.touching, slides: header.slides },
        { touching: false, slides: false },
        worn,
      )
      // Import and Tools have their words together, or neither has.
      const worded = await wordedButtons(page)
      if (width <= 560) assert.deepEqual(worded, ['New'], worn)
      else if (width >= 821) {
        assert.deepEqual(worded, ['New', 'Import', 'Tools'], worn)
      } else {
        assert.equal(worded.includes('Import'), worded.includes('Tools'), worn)
      }
    }
    // The name is what a screen reader reads first, and nothing to press.
    const name = page.getByRole('heading', { level: 1, name: 'Gakufu' })
    assert.equal(await name.count(), 1, look)
    assert.equal(await name.getByRole('button').count(), 0, look)
    const box = await name.boundingBox()
    assert.ok(box && box.width <= 1 && box.height <= 1, look)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

// The words in sight that are set under 11 pixels, but for the round label's
// first lines, which say again what the library shows, and drawings.
function tooSmall(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('body *')].flatMap((element) => {
      const words = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim())
        .join('')
      const size = Number.parseFloat(getComputedStyle(element).fontSize)
      const isRead = !element.closest('svg, .sticker span')
      return words && isRead && element.checkVisibility() && size < 11
        ? [`${words} at ${size}`]
        : []
    }),
  )
}

test('no words are set under 11 pixels in any look, on a laptop, a tablet, or a phone', async () => {
  for (const look of LOOKS) {
    const { page, errors } = await openWith({ look })
    await page.locator(`:root[data-look=${look}]`).waitFor()
    const isLargeEnough = async (where: string) => {
      for (const width of [1440, 1280, 1180, 768, 390]) {
        await page.setViewportSize({ width, height: 900 })
        assert.deepEqual(await tooSmall(page), [], `${look}, ${where}`)
      }
    }
    await isLargeEnough('the library')
    await openSample(page, 'Ode to Joy')
    await page.keyboard.press('e')
    await isLargeEnough('the editor')
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('Help opens at what is on the screen: the library, a form open over it, a mode, and a panel before its mode', async () => {
  const { page, errors } = await openApp()
  const help = page.getByRole('dialog', { name: 'Help' })
  const button = page.getByRole('button', { name: 'Help', exact: true })
  const openAt = async (entry: string, open = () => button.click()) => {
    await open()
    // Whole in what Help shows, and unfolded where it folds.
    await page.waitForFunction((at) => {
      const shown = document.querySelector(at)
      const body = shown?.closest('.popover-body')
      if (!shown || !body) return false
      const [outer, inner] = [body, shown].map((element) =>
        element.getBoundingClientRect(),
      )
      return (
        outer !== undefined &&
        inner !== undefined &&
        inner.top >= outer.top &&
        inner.bottom <= outer.bottom &&
        (!(shown instanceof HTMLDetailsElement) || shown.open)
      )
    }, entry)
    await page.keyboard.press('Escape')
    await help.waitFor({ state: 'hidden' })
  }
  await openAt('#help-library')
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  const tab = page.getByLabel('Tab or chord sheet')
  await tab.fill('Am  C  G')
  await openAt('#help-files')
  // What was typed is there when the form is opened again.
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  assert.equal(await tab.inputValue(), 'Am  C  G')
  await page.keyboard.press('Escape')

  await openSample(page, 'Ode to Joy')
  await openAt('#help-view')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await openAt('#help-notes', () => page.keyboard.press('F1'))
  await page.getByRole('button', { name: 'Fingering', exact: true }).click()
  await page.getByRole('complementary', { name: 'Fingering' }).waitFor()
  await openAt('#help-hands')
  await button.click()
  await help.locator('#help-hands').waitFor()
  assert.deepEqual(
    await help
      .locator('section')
      .evaluateAll((here) => here.map(({ id }) => id)),
    ['help-hands', 'help-notes'],
  )
  assert.deepEqual(errors, [])
})

test('the search in Help shows the entries that have its words, open', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByLabel('Search Help').fill('setlist')
  await page.getByText('A list is pieces to play in order').waitFor()
  assert.equal(await page.getByText('Everything you have is here.').count(), 0)
  assert.equal(await page.getByText('Nothing here has those words.').count(), 0)
  await page.getByLabel('Search Help').fill('hemi zither')
  await page.getByText('Nothing here has those words.').waitFor()
  assert.deepEqual(errors, [])
})

test('no screen shows a “?”, nor two buttons for Help', async () => {
  const { page, errors } = await openApp()
  const seen = () =>
    page
      .locator('button')
      .evaluateAll((buttons) =>
        buttons
          .filter(
            (button) =>
              button.checkVisibility() &&
              (button.textContent.includes('?') ||
                button.getAttribute('popovertarget') === 'help'),
          )
          .map((button) => button.textContent),
      )
  assert.deepEqual(await seen(), ['Help'])
  for (const name of ['New', 'Import', 'Options']) {
    await page.getByRole('button', { name }).click()
    assert.deepEqual(await seen(), ['Help'])
    await page.keyboard.press('Escape')
  }
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'n', 'Escape', ':']) {
    await page.keyboard.press(key)
    assert.deepEqual(await seen(), ['Help'])
  }
  assert.deepEqual(errors, [])
})

test('no bar, menu, status line, Help, or Find of a score says Stack, Lyrics, Chords, or More', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // A name that a mode, a menu, or a command had. Help's list of its other
  // entries is headed “More”, which is no menu.
  const old = () =>
    page
      .locator(
        'button, summary, h3, #help p, [role=option] .title, .status .mode, .status .hint',
      )
      .evaluateAll((named) =>
        named
          .filter((one) => one.checkVisibility())
          .filter(
            (one) =>
              /\b(stack|lyrics)\b|^chords\b/i.test(one.textContent.trim()) ||
              (one.matches('button') && one.textContent.trim() === 'More'),
          )
          .map((one) => one.textContent),
      )
  const mode = page.locator('.status .mode')
  for (const [key, word] of [
    ['e', 'Edit'],
    ['n', 'Notes'],
    ['o', 'Notes · Chord'],
    ['w', 'Words'],
    ['Escape', 'Edit'],
    ['q', 'Chord names'],
    ['Escape', 'Edit'],
    ['m', 'Measures'],
    ['Escape', 'Edit'],
  ] as const) {
    await page.keyboard.press(key)
    assert.equal(await mode.textContent(), word)
    assert.deepEqual(await old(), [], word)
  }
  for (const menu of ['Marks', 'Measure', 'Note']) {
    await openFrom(page, menu)
    await page.getByRole('dialog', { name: menu }).waitFor()
    assert.deepEqual(await old(), [], menu)
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('?')
  await page.getByRole('dialog', { name: 'Help' }).locator('section').waitFor()
  await page.getByText('Words and chord names').click()
  assert.deepEqual(await old(), [], 'Help')
  await page.keyboard.press('Escape')
  // Find lists every command there is.
  await page.keyboard.press(':')
  await page.getByRole('option', { name: /^Words mode/ }).waitFor()
  assert.deepEqual(await old(), [], 'Find')
  assert.deepEqual(errors, [])
})

test('“This score” has a recorder’s choices for a recorder part alone, each named once', async () => {
  const { page, errors } = await openApp()
  const panel = page.getByRole('tabpanel', { name: 'This score' })
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Options' }).click()
  await panel.getByRole('textbox', { name: 'Title' }).waitFor()
  const sizes = panel.getByRole('group', { name: 'Recorder', exact: true })
  assert.equal(await sizes.count(), 0)
  await page.keyboard.press('Escape')
  await page.goBack()
  await openSample(page, 'Jingle Bells')
  await page.keyboard.press('e')
  await page.getByRole('button', { name: 'Options' }).click()
  assert.deepEqual(await sizes.getByRole('button').allTextContents(), [
    'Soprano',
    'Alto',
  ])
  // How it is fingered is with the rest of how it is drawn.
  await panel.getByText('Layout', { exact: true }).click()
  await panel
    .getByRole('group', { name: 'Fingering' })
    .getByRole('button', { name: 'German' })
    .waitFor()
  assert.deepEqual(errors, [])
})

test('“Layout” in “This score” has the line breaks and the text of every score, and the staves of a piano’s alone', async () => {
  const { page, errors } = await openApp()
  const panel = page.getByRole('tabpanel', { name: 'This score' })
  const inLayout = async (sample: string) => {
    await openSample(page, sample)
    await page.keyboard.press('e')
    await page.getByRole('button', { name: 'Options' }).click()
    await panel.getByText('Layout', { exact: true }).click()
    const fold = panel.locator('details').filter({ hasText: 'Layout' })
    await fold.locator('.field').first().waitFor()
    return fold
      .locator(':is(.field, .setting) > span:first-child')
      .allTextContents()
  }
  assert.deepEqual(await inLayout('Ode to Joy'), [
    'Line breaks',
    'Piano staves',
    'Text above the music',
    'Text below the music',
  ])
  await panel
    .getByRole('combobox', { name: 'Line breaks' })
    .selectOption('Every 3 measures')
  // The number at the start of the second line is of its first measure.
  await page.locator('.systems svg').getByText('4', { exact: true }).waitFor()
  await page.goBack()
  assert.deepEqual(await inLayout('Jingle Bells'), [
    'Line breaks',
    'Fingering',
    'Text above the music',
    'Text below the music',
  ])
  assert.deepEqual(errors, [])
})

test('a look with a ground of its own offers no choice of light or dark, and is light on a dark system', async () => {
  const context = await newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('button', { name: 'Options' }).click()
  const theme = page.getByRole('radiogroup', { name: 'Light or dark' })
  await theme.waitFor()
  await page.getByRole('radio', { name: 'Riso' }).check()
  await theme.waitFor({ state: 'detached' })
  await page.locator(':root[data-look=riso]').waitFor()
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.hasAttribute('data-dark'),
    ),
    false,
  )
  await page.getByRole('radio', { name: 'Label' }).check()
  await theme.waitFor()
  await page.locator(':root[data-dark]').waitFor()
})

test('Riso has a switch for its simpler print, which is kept, and no other look has one', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Options' }).click()
  const simpler = page.getByRole('switch', { name: 'Simpler print' })
  assert.equal(await simpler.count(), 0)
  await page.getByRole('radio', { name: 'Riso' }).check()
  await page.locator(':root[data-look=riso]').waitFor()
  // What the page wears, and whether the screen of dots is printed.
  const printed = () =>
    page.evaluate(() => ({
      print: document.documentElement.dataset.riso,
      screen: getComputedStyle(document.body, '::before').content !== 'none',
    }))
  assert.equal(await simpler.isChecked(), false)
  assert.deepEqual(await printed(), { print: 'full', screen: true })
  await simpler.check()
  assert.deepEqual(await printed(), { print: 'simple', screen: false })
  await page.reload()
  await page.locator(':root[data-look=riso]').waitFor()
  assert.deepEqual(await printed(), { print: 'simple', screen: false })
  await page.getByRole('button', { name: 'Options' }).click()
  assert.equal(await simpler.isChecked(), true)
  await page.getByRole('radio', { name: 'Label' }).check()
  await page.locator(':root[data-look=label]').waitFor()
  assert.equal(await simpler.count(), 0)
  assert.deepEqual(errors, [])
})

// A phone's screen, which is what the phone is worked with.
const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
}

test('a phone that chose no look, or one that is gone, starts in Sheer as vellum, a computer in Label, and a look that was chosen stays', async () => {
  const worn = (page: Page) =>
    page.evaluate(() => {
      const { look, sheer } = document.documentElement.dataset
      return { look, sheer }
    })
  const nothingKept: Record<string, string> = {}
  for (const kept of [nothingKept, { look: 'plain' }, { look: 'treatise' }]) {
    const phone = await openWith(kept, PHONE)
    await phone.page.locator(':root[data-look]').waitFor()
    assert.deepEqual(await worn(phone.page), { look: 'sheer', sheer: 'vellum' })
    assert.deepEqual(phone.errors, [])
    await phone.page.close()
  }
  const computer = await openWith({})
  assert.deepEqual(await worn(computer.page), {
    look: 'label',
    sheer: undefined,
  })
  for (const look of ['label', 'riso']) {
    const { page } = await openWith({ look }, PHONE)
    await page.locator(`:root[data-look=${look}]`).waitFor()
    assert.deepEqual(await worn(page), { look, sheer: undefined })
    await page.close()
  }
})

test('Sheer has its two kinds beside its picture, each fetched when it is first worn and kept, and no other look has them', async () => {
  const { page, errors } = await openApp()
  const fetched: string[] = []
  page.on('response', (response) => {
    const [name] = /(sheer|vellum|glass)[^/]*\.css$/.exec(response.url()) ?? []
    if (name) fetched.push(name.replace(/-[^.]*\.css$/, ''))
  })
  await page.getByRole('button', { name: 'Options' }).click()
  const kinds = page.getByRole('radiogroup', { name: 'Kind' })
  assert.equal(await kinds.count(), 0)
  await page.getByRole('radio', { name: 'Sheer' }).check()
  await page.locator(':root[data-look=sheer][data-sheer=vellum]').waitFor()
  assert.equal(
    await kinds.getByRole('radio', { name: 'Vellum' }).isChecked(),
    true,
  )
  // Glass is not fetched for the pictures: only what is worn is.
  assert.deepEqual(fetched.toSorted(), ['sheer', 'vellum'])
  const frost = () =>
    page
      .locator('#options')
      .evaluate((box) => getComputedStyle(box).backdropFilter)
  assert.equal(await frost(), 'blur(18px) saturate(1.4)')
  await kinds.getByText('Glass').click()
  await page.locator(':root[data-sheer=glass]').waitFor()
  assert.deepEqual(fetched.toSorted(), ['glass', 'sheer', 'vellum'])
  assert.equal(await frost(), 'blur(5px) saturate(1.8)')
  await page.reload()
  await page.locator(':root[data-look=sheer][data-sheer=glass]').waitFor()
  await page.getByRole('button', { name: 'Options' }).click()
  assert.equal(
    await kinds.getByRole('radio', { name: 'Glass' }).isChecked(),
    true,
  )
  await page.getByRole('radio', { name: 'Label' }).check()
  await page.locator(':root[data-look=label]').waitFor()
  assert.equal(await kinds.count(), 0)
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.sheer),
    undefined,
  )
  assert.deepEqual(errors, [])
})

// The words and signs in what is open that stand on something see-through, and
// read at under 4.5 to 1 there once the darkest or the lightest ground lies
// under it with no blur to help.
function faintOnSheer(page: Page, within: string): Promise<string[]> {
  return page.evaluate((within) => {
    type Colour = [number, number, number, number]
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('The browser has no canvas')
    const parsed = (colour: string): Colour => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = colour
      context.fillRect(0, 0, 1, 1)
      const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(
        0,
        0,
        1,
        1,
      ).data
      return alpha === 0 ? [0, 0, 0, 0] : [red, green, blue, alpha / 255]
    }
    const over = (top: Colour, under: Colour): Colour => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
      1,
    ]
    const linear = (part: number) => {
      const share = part / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    }
    const light = ([red, green, blue]: Colour) =>
      0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    const ratio = (one: Colour, other: Colour) => {
      const [high, low] = [light(one), light(other)].toSorted((a, b) => b - a)
      return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05)
    }
    const found: string[] = []
    for (const box of document.querySelectorAll<HTMLElement>(
      `:is(${within}) *`,
    )) {
      const hasWords = [...box.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      )
      const isSign = box.matches('svg.icon')
      if (!hasWords && !isSign) continue
      if (!box.checkVisibility({ visibilityProperty: true })) continue
      if (box.closest(':disabled, [aria-disabled=true], [inert]')) continue
      // What lies under it, from itself out to the first thing that lets
      // nothing through.
      const layers: Colour[] = []
      let isSolid = false
      for (let at: HTMLElement | null = box; at; at = at.parentElement) {
        // A plate under what is in it lies over its own ground.
        const plate = getComputedStyle(at, '::before')
        const grounds: Colour[] = [
          ...(plate.position === 'absolute' ? [plate.backgroundColor] : []),
          getComputedStyle(at).backgroundColor,
        ].map(parsed)
        for (const ground of grounds) if (ground[3] > 0) layers.push(ground)
        isSolid = grounds.some((ground) => ground[3] === 1)
        if (isSolid || at.matches(within)) break
      }
      if (isSolid) continue
      const ink = parsed(getComputedStyle(box).color)
      for (const ground of [
        [0, 0, 0, 1],
        [255, 255, 255, 1],
      ] satisfies Colour[]) {
        const under = layers.reduceRight(
          (below, layer) => over(layer, below),
          ground,
        )
        const is = ratio(over(ink, under), under)
        if (is < 4.5) {
          const name =
            box.textContent?.trim().slice(0, 20) ||
            box.parentElement?.getAttribute('aria-label')
          found.push(
            `${name} is ${is.toFixed(2)} over ${ground[0] === 0 ? 'black' : 'white'}`,
          )
        }
      }
    }
    return [...new Set(found)]
  }, within)
}

test('in both kinds of Sheer, light and dark, what stands on something see-through reads at 4.5 to 1 over black and over white', async () => {
  for (const sheer of ['vellum', 'glass']) {
    for (const theme of ['light', 'dark']) {
      const worn = `${sheer}, ${theme}`
      const { page, errors } = await openWith(
        { look: 'sheer', sheer, theme, circle: 'on' },
        PHONE,
      )
      await page.locator(`:root[data-sheer=${sheer}]`).waitFor()
      await page.getByRole('button', { name: 'Options' }).tap()
      assert.deepEqual(
        await faintOnSheer(page, '#options'),
        [],
        `Options, ${worn}`,
      )
      await page.getByRole('button', { name: 'Close' }).tap()
      await page
        .getByRole('button', { name: /^More for/ })
        .first()
        .tap()
      const rowMenu = '.menu [role="menu"]'
      await page.locator(rowMenu).waitFor()
      assert.deepEqual(
        await faintOnSheer(page, rowMenu),
        [],
        `the menu of a row, ${worn}`,
      )
      await page.touchscreen.tap(195, 400)
      await page.locator(rowMenu).waitFor({ state: 'detached' })
      await page.getByRole('link', { name: /Ode to Joy/ }).tap()
      await page.locator('.systems svg').first().waitFor()
      await page.getByRole('button', { name: 'Options' }).tap()
      assert.deepEqual(
        await faintOnSheer(page, '#options'),
        [],
        `This score, ${worn}`,
      )
      await page.getByRole('button', { name: 'Close' }).tap()
      const head = await page
        .locator('.systems .vf-notehead')
        .nth(2)
        .boundingBox()
      assert.ok(head)
      await page.touchscreen.tap(
        head.x + head.width / 2,
        head.y + head.height / 2,
      )
      await page.getByRole('button', { name: 'Change', exact: true }).tap()
      await page.getByRole('menu').waitFor()
      assert.deepEqual(
        await faintOnSheer(page, '.circle, .circle-button'),
        [],
        `the circle, ${worn}`,
      )
      await page.getByRole('menu').getByLabel('More', { exact: true }).tap()
      assert.deepEqual(
        await faintOnSheer(page, '.plus-sheet'),
        [],
        `More, ${worn}`,
      )
      await page.getByRole('button', { name: 'Marks', exact: true }).tap()
      await page.getByRole('dialog', { name: 'Marks' }).waitFor()
      assert.deepEqual(
        await faintOnSheer(page, '#menu-marks'),
        [],
        `Marks, ${worn}`,
      )
      await page.getByRole('button', { name: 'Close' }).tap()
      // What a finger is told over the foot, and where it took something away.
      await page.getByRole('button', { name: 'What to do' }).tap()
      await page.getByRole('menuitem', { name: 'Copy', exact: true }).tap()
      await page.locator('.saying').waitFor()
      // The circle that Copy was on goes as a picture of itself.
      await page.locator('.circle-parting').waitFor({ state: 'detached' })
      assert.deepEqual(
        await faintOnSheer(page, '.saying'),
        [],
        `what was copied, ${worn}`,
      )
      await page.getByRole('button', { name: 'Don’t paste' }).tap()
      await page.getByRole('button', { name: 'What to do' }).tap()
      await page.getByRole('menu').getByLabel('Delete', { exact: true }).tap()
      await page.locator('.circle-said').waitFor()
      assert.deepEqual(
        await faintOnSheer(page, '.circle-said'),
        [],
        `what was deleted, ${worn}`,
      )
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
})

test('in both kinds of Sheer, light and dark, what is on a computer’s bars and in its menus reads at 4.5 to 1 over black and over white', async () => {
  for (const sheer of ['vellum', 'glass']) {
    for (const theme of ['light', 'dark']) {
      const worn = `${sheer}, ${theme}`
      const { page, errors } = await openWith({ look: 'sheer', sheer, theme })
      await page.locator(`:root[data-sheer=${sheer}]`).waitFor()
      await openSample(page, 'Ode to Joy')
      await page.keyboard.press('n')
      await page.getByRole('toolbar', { name: 'Editing' }).waitFor()
      for (const bar of ['.bar.top', '.bar.edit']) {
        assert.deepEqual(await faintOnSheer(page, bar), [], `${bar}, ${worn}`)
      }
      await page.locator('.sheet').click({
        button: 'right',
        position: { x: 20, y: 400 },
      })
      await page.getByRole('menu').waitFor()
      assert.deepEqual(
        await faintOnSheer(page, '.menu[role=menu]'),
        [],
        `a menu, ${worn}`,
      )
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Options' }).click()
      assert.deepEqual(
        await faintOnSheer(page, '#options'),
        [],
        `Options, ${worn}`,
      )
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
})

// How a row at the foot of a phone is drawn: the plate under it, a button of it,
// and the one that is filled, each with its ground, its edge, its corners, its
// shadow, and its ink, and how far in from the screen's edges the row and its
// buttons stand.
function rowDrawn(page: Page, row: string, button: string, filled: string) {
  return page.locator(row).evaluate(
    (row, { button, filled }) => {
      const drawn = (element: Element | null, part?: string) => {
        if (!element) throw new Error('The row has no such button')
        const style = getComputedStyle(element, part)
        const { borderTopWidth: edge, borderTopColor } = style
        return {
          ground: style.backgroundColor,
          frost: style.backdropFilter,
          edge: edge === '0px' ? 'none' : `${edge} ${borderTopColor}`,
          corners: style.borderTopLeftRadius,
          shadow: style.boxShadow,
          ...(part === undefined && { ink: style.color }),
        }
      }
      const plate = row.getBoundingClientRect()
      const last = row.querySelector(filled)?.getBoundingClientRect()
      return {
        plate: drawn(row, '::before'),
        button: drawn(row.querySelector(button)),
        filled: drawn(row.querySelector(filled)),
        inFromEdge: [plate.left, innerWidth - plate.right],
        overEdge: [plate.bottom, last?.bottom ?? 0].map(
          (bottom) => innerHeight - bottom,
        ),
      }
    },
    { button, filled },
  )
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, settings] of [
    ['Vellum', { look: 'sheer', sheer: 'vellum' }],
    ['Glass', { look: 'sheer', sheer: 'glass' }],
    ['Label', { look: 'label' }],
    ['Riso', { look: 'riso' }],
    ['Material', { look: 'material' }],
  ] as const) {
    test(`on a phone in ${name}, in the ${scheme}, the row under a score is drawn as the library’s is, and what is said over it has the same buttons`, async () => {
      const { page, errors } = await openWith(
        { ...settings, circle: 'on' },
        { ...PHONE, colorScheme: scheme },
      )
      await coverEdges(page, { top: 59, bottom: 34 })
      const ofLibrary = await rowDrawn(
        page,
        '.library > header',
        'button[aria-label="Search"]',
        'button.primary',
      )
      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })
      await openSample(page, 'Ode to Joy')
      const note = await notehead(page, 1)
      await page.touchscreen.tap(note.x, note.y)
      await button('Change').waitFor()
      // A button with a word has the corners of New, where the library's other
      // buttons, which are signs alone, are round.
      const expected = {
        ...ofLibrary,
        button: { ...ofLibrary.button, corners: ofLibrary.filled.corners },
      }
      const ofScore = () =>
        rowDrawn(page, '.cells', '.tool:not(.primary)', '.tool.primary')
      assert.deepEqual(await ofScore(), expected, 'what was touched')

      await button('Copy').tap()
      const ofMessage = await rowDrawn(
        page,
        '.saying',
        '.tool:not(.primary)',
        '.tool.primary',
      )
      assert.deepEqual(ofMessage.filled, ofLibrary.filled, 'Paste')
      assert.deepEqual(ofMessage.button, ofLibrary.button, 'Don’t paste')
      await button('Don’t paste').tap()

      await button('Change').tap()
      await page.getByRole('menu').waitFor()
      assert.deepEqual(await ofScore(), expected, 'a note')
      assert.deepEqual(errors, [])
    })
  }
}

// Whether anything besides the page lies under what is open: whether a picture
// of its place, with it made clear, is another one with the page alone. The
// paper that the music fades into at the foot of a phone is the page's own, and
// is left out of both: under a blur its fading is drawn a shade otherwise.
async function showsMoreThanPage(page: Page, open: Locator): Promise<boolean> {
  const box = await open.boundingBox()
  assert.ok(box)
  // Inside its round corners, and inside the plate of a circle.
  const inset = 42
  const clip = {
    x: box.x + inset,
    y: box.y + inset,
    width: box.width - 2 * inset,
    height: box.height - 2 * inset,
  }
  const without = await page.addStyleTag({
    content: `[data-lies-over], .circle-layer { opacity: 0 !important }
      .foot-margin { display: none !important }`,
  })
  const under = await page.screenshot({ clip })
  const alone = await page.addStyleTag({
    content: `.editor > :not(.work), .work > :not(.stage),
      .stage > :not(.sheet), .library > header {
        visibility: hidden !important;
      }`,
  })
  const ofPage = await page.screenshot({ clip })
  for (const style of [alone, without]) {
    await style.evaluate((tag) => tag.parentNode?.removeChild(tag))
  }
  return !under.equals(ofPage)
}

for (const size of [PHONE.viewport, { width: 1180, height: 820 }]) {
  test(`in Sheer nothing that stands still is seen through what opens over it, on a screen ${size.width} wide`, async () => {
    const { page, errors } = await openWith(
      { look: 'sheer', sheer: 'glass', circle: 'on' },
      { ...PHONE, viewport: size },
    )
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true }).filter({ visible: true })
    const dialog = (name: string) => page.getByRole('dialog', { name })
    const shown: string[] = []
    const look = async (name: string, open: Locator) => {
      await open.waitFor()
      await page.waitForFunction(() => document.getAnimations().length === 0)
      if (await showsMoreThanPage(page, open)) shown.push(name)
    }
    await button('New').tap()
    await look('New', dialog('New'))
    await page.keyboard.press('Escape')
    await button('Import').tap()
    await look('Import', dialog('Import'))
    await page.keyboard.press('Escape')
    await page
      .locator('.rows')
      .getByRole('button', { name: /^More for/ })
      .last()
      .tap()
    await look('the menu of a row', page.getByRole('menu'))
    await page.keyboard.press('Escape')

    await page.getByRole('link', { name: /Ode to Joy/ }).tap()
    await page.locator('.systems svg').first().waitFor()
    await button('Options').tap()
    await look('Options', dialog('Options'))
    await page.keyboard.press('Escape')
    await page.locator('.circle-button').tap()
    const plate = page.locator(
      '.circle-layer:not(.circle-parting) .circle-plate',
    )
    await look('the circle', plate)
    await page.getByRole('menuitem', { name: 'Edit' }).tap()
    await page.locator('.cells').waitFor()
    await page.locator('.circle-button').tap()
    await look('the circle while changing', plate)
    await page.getByRole('menu').getByLabel('More', { exact: true }).tap()
    await look('More', dialog('More'))
    await button('Marks').tap()
    await look('Marks', dialog('Marks'))
    await page.keyboard.press('Escape')
    await button('Options').tap()
    await look('Options while changing', dialog('Options'))
    assert.deepEqual(shown, [])
    assert.deepEqual(errors, [])
  })
}

// What stands still and lies under a see-through bar, or under a button that
// floats, and what scrolls and does so before it is scrolled: each by its words.
// What opens over the page is not asked.
function underBars(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const isSeeThrough = (element: Element) =>
      [undefined, '::before'].some((part) => {
        const { backdropFilter, content } = getComputedStyle(element, part)
        return backdropFilter !== 'none' && (!part || content !== 'none')
      })
    const plates = [...document.querySelectorAll<HTMLElement>('body *')].filter(
      (element) =>
        element.checkVisibility({ visibilityProperty: true }) &&
        !element.closest('[data-lies-over]') &&
        isSeeThrough(element),
    )
    const scrollerOf = (element: Element) => {
      for (let at = element.parentElement; at; at = at.parentElement) {
        const { overflowY } = getComputedStyle(at)
        if (overflowY === 'auto' && at.scrollHeight > at.clientHeight) return at
      }
      return undefined
    }
    const boxesOf = (element: Element) => {
      return [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .filter((node) => node.textContent?.trim())
        .flatMap((node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          // A sign of the music font has a far higher box than it is drawn in.
          const own = element.getBoundingClientRect()
          return [...range.getClientRects()].map((box) => {
            const left = Math.max(box.left, own.left)
            const top = Math.max(box.top, own.top)
            return new DOMRect(
              left,
              top,
              Math.min(box.right, own.right) - left,
              Math.min(box.bottom, own.bottom) - top,
            )
          })
        })
        .filter((box) => box.width > 1 && box.height > 1)
    }
    const found = new Set<string>()
    for (const element of document.querySelectorAll('body *')) {
      const isSeen = element.checkVisibility({ visibilityProperty: true })
      if (!isSeen || element.closest('[data-lies-over]')) continue
      const scroller = scrollerOf(element)
      for (const box of boxesOf(element)) {
        const over = plates.find((plate) => {
          const on = plate.getBoundingClientRect()
          const isFoot = on.top > innerHeight / 2
          const mayScrollUnder =
            scroller &&
            !scroller.contains(plate) &&
            (isFoot || scroller.scrollTop > 0)
          return (
            !plate.contains(element) &&
            !mayScrollUnder &&
            box.left < on.right - 1 &&
            box.right > on.left + 1 &&
            box.top < on.bottom - 1 &&
            box.bottom > on.top + 1
          )
        })
        if (over) {
          const what = element.textContent?.trim().slice(0, 20) || 'a note'
          found.add(`${what} under ${over.className || over.textContent}`)
        }
      }
    }
    return [...found]
  })
}

for (const [device, options] of [
  ['a computer', { viewport: { width: 1280, height: 800 } }],
  ['an iPad', { ...PHONE, viewport: { width: 1180, height: 820 } }],
  ['a phone', PHONE],
] as const) {
  test(`in Sheer on ${device} nothing that stands still lies under a bar on any screen, and only what is scrolled passes under one`, async () => {
    const { page, errors } = await openWith(
      { look: 'sheer', sheer: 'vellum', circle: 'on' },
      options,
    )
    const isClear = async (where: string) => {
      await fitted(page)
      assert.deepEqual(await underBars(page), [], where)
    }
    await isClear('the library')
    for (const tool of ['tuner', 'metronome', 'chords', 'record']) {
      await page.evaluate((to) => {
        location.hash = `#/tools/${to}`
      }, tool)
      await page.locator('.tools-screen > main').waitFor()
      await isClear(tool)
    }
    await page.goto(address)
    await libraryListed(page)
    await openSample(page, 'Ode to Joy')
    await isClear('a score')
    const sheet = page.locator('.sheet')
    await sheet.evaluate((element) => {
      element.scrollTop = 200
    })
    await isClear('a score that is scrolled')
    await sheet.evaluate((element) => {
      element.scrollTop = 0
    })
    await page.keyboard.press('n')
    await page.locator('.editor[data-mode=notes]').waitFor()
    await sheet.evaluate((element) => {
      element.scrollTop = 0
    })
    await isClear('a score that is written')
    await page.goto(address)
    await libraryListed(page)
    await paste(page)
    await isClear('a song')
    assert.deepEqual(errors, [])
  })
}

test('with a mouse the notes stand where they do in Label under the bars of Sheer, which the music scrolls under, and a line that is gone to is clear of them', async () => {
  const placeOfMusic = (page: Page) =>
    page.locator('.systems').evaluate((one) => {
      const { left, top, width } = one.getBoundingClientRect()
      return [left, top, width]
    })
  const size = { viewport: { width: 1280, height: 600 } }
  const label = await openWith({ look: 'label' }, size)
  await openSample(label.page, 'Ode to Joy')
  const { page, errors } = await openWith({ look: 'sheer' }, size)
  await openSample(page, 'Ode to Joy')
  const inLabel = await placeOfMusic(label.page)
  // Label has a heavier rule under its bars than any other look.
  const isThere = (place: number[]) =>
    place.every((at, index) => Math.abs(at - (inLabel[index] ?? 0)) <= 2)
  const viewed = await placeOfMusic(page)
  assert.ok(isThere(viewed), `${viewed} and ${inLabel}`)
  await page.keyboard.press('e')
  assert.deepEqual(await placeOfMusic(page), viewed)

  const foot = await page
    .locator('.bar.edit')
    .evaluate((bar) => bar.getBoundingClientRect().bottom)
  await page.keyboard.press('End')
  await fitted(page)
  const scrolled = await page
    .locator('.sheet')
    .evaluate((sheet) => sheet.scrollTop)
  assert.ok(scrolled > 0, 'The last line is scrolled to')
  await page.keyboard.press('Home')
  await fitted(page)
  const back = await page.locator('.overlay .selected').boundingBox()
  assert.ok(back && back.y > foot, 'The first line is clear of the bars')
  assert.deepEqual(errors, [])
})

test('settings kept before Riso had a simpler print load with the whole of it', async () => {
  const { page, errors } = await openWith({ look: 'riso', accent: 'teal' })
  await page.locator(':root[data-look=riso]').waitFor()
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'riso',
      riso: 'full',
      accent: 'teal',
      paper: 'white',
      pointer: 'mouse',
      keys: '',
    },
  )
  assert.deepEqual(errors, [])
})

test('whoever chose a look that is gone wears Label, with everything else as it was chosen', async () => {
  for (const look of ['plain', 'treatise']) {
    const { page, errors } = await openWith({
      look,
      theme: 'dark',
      accent: 'teal',
      paper: 'cream',
      scoreSize: 'large',
    })
    assert.deepEqual(
      await page.evaluate(() => ({ ...document.documentElement.dataset })),
      {
        look: 'label',
        dark: '',
        accent: 'teal',
        paper: 'cream',
        pointer: 'mouse',
        keys: '',
      },
      look,
    )
    await page.getByRole('button', { name: 'Options' }).click()
    await unfold(page, 'Colour and paper')
    for (const name of ['Label', 'Dark', 'Teal', 'Cream', 'Large']) {
      const choice = page.getByRole('radio', { name, exact: true })
      assert.equal(await choice.isChecked(), true, `${look}: ${name}`)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('when the system goes dark while the page is open, the page and the pictures of Options follow it', async () => {
  const context = await newContext({ colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('button', { name: 'Options' }).click()
  const picture = page.locator('.miniature[data-look=label]')
  await picture.locator('.mini-bar').waitFor()
  const dark = async () => ({
    page: await page.locator(':root[data-dark]').count(),
    picture: await picture.and(page.locator('[data-dark]')).count(),
  })
  assert.deepEqual(await dark(), { page: 0, picture: 0 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator(':root[data-dark]').waitFor()
  assert.deepEqual(await dark(), { page: 1, picture: 1 })
  await context.close()
})

test('a theme chosen against the system’s stays when the system’s scheme changes, and after a reload', async () => {
  const context = await newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto(address)
  await page.locator(':root[data-dark]').waitFor()
  await page.getByRole('button', { name: 'Options' }).click()
  await answer(page, 'Light or dark', 'Light')
  const shown = () =>
    page.evaluate(() => ({
      dark: document.documentElement.hasAttribute('data-dark'),
      scheme: document.documentElement.style.colorScheme,
    }))
  const light = { dark: false, scheme: 'light' }
  assert.deepEqual(await shown(), light)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    assert.deepEqual(await shown(), light, colorScheme)
  }
  await page.reload()
  await page.locator(':root[data-look]').waitFor()
  assert.deepEqual(await shown(), light)
  await context.close()
})

// The score's sheet and the desk it lies on, as the browser draws them: the
// drawn music is turned over on a dark sheet, and the line that follows the
// sound has the colour.
function sheetShown(page: Page) {
  return page.evaluate(() => {
    const styleOf = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`The page has no ${selector}`)
      return getComputedStyle(element)
    }
    return {
      desk: styleOf('body').backgroundColor,
      paper: styleOf('.page').backgroundColor,
      title: styleOf('.heading h2').color,
      music: styleOf('.systems svg').filter,
      playhead: styleOf('.playhead').borderLeftColor,
    }
  })
}

test('a dark theme leaves the score on its light paper where Options says so, with the app dark around it, and the choice is kept', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await openOptions(page)
  await answer(page, 'Light or dark', 'Dark')
  assert.deepEqual(await sheetShown(page), {
    desk: 'rgb(9, 9, 9)',
    paper: 'rgb(22, 21, 20)',
    title: 'rgb(235, 232, 225)',
    music: 'invert(1) hue-rotate(180deg)',
    playhead: 'rgb(229, 98, 61)',
  })
  await unfold(page, 'Colour and paper')
  const choice = page.getByRole('group', { name: 'Score when dark' })
  assert.equal(await choice.getByLabel('As the app').isChecked(), true)
  await choice.getByLabel('On its paper').check()
  const light = {
    desk: 'rgb(9, 9, 9)',
    paper: 'rgb(246, 244, 238)',
    title: 'rgb(21, 21, 20)',
    music: 'none',
    playhead: 'rgb(168, 58, 34)',
  }
  assert.deepEqual(await sheetShown(page), light)
  // The paper chosen is the score's, and its picture shows it.
  await unfold(page, 'Colour and paper')
  await page.getByRole('radio', { name: 'Cream' }).check()
  const cream = { ...light, paper: 'rgb(241, 230, 204)' }
  assert.deepEqual(await sheetShown(page), cream)
  assert.equal(
    await page
      .locator('[data-setting=paper] input:checked ~ .sheet-of')
      .evaluate((sheet) => getComputedStyle(sheet).backgroundColor),
    'rgb(241, 230, 204)',
  )
  // A light theme has nothing to leave light, and what is chosen for a dark
  // one waits for it.
  await answer(page, 'Light or dark', 'Light')
  assert.equal(await choice.getByLabel('On its paper').isChecked(), true)
  await answer(page, 'Light or dark', 'Dark')
  assert.equal(await choice.getByLabel('On its paper').isChecked(), true)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(await sheetShown(page), cream)
  assert.deepEqual(errors, [])
})

test('a score left light is on the look’s own light paper in every look with a dark page, under a dark system, forced colours, and in print', async () => {
  const sheets = {
    label: {
      desk: 'rgb(9, 9, 9)',
      paper: 'rgb(241, 230, 204)',
      title: 'rgb(21, 21, 20)',
      music: 'none',
      playhead: 'rgb(168, 58, 34)',
    },
  }
  for (const [look, sheet] of Object.entries(sheets)) {
    for (const forcedColors of ['none', 'active'] as const) {
      // The theme is the system's, which is dark.
      const { page, errors } = await openWith(
        { look, darkScore: 'light', paper: 'cream' },
        { colorScheme: 'dark', forcedColors },
      )
      await openSample(page, 'Ode to Joy')
      const shown = await sheetShown(page)
      // With forced colours the ground around the sheet is the browser's.
      assert.deepEqual(
        forcedColors === 'active' ? { ...shown, desk: sheet.desk } : shown,
        sheet,
        `${look}, forced colours ${forcedColors}`,
      )
      await page.emulateMedia({ media: 'print' })
      assert.equal((await sheetShown(page)).paper, 'rgb(255, 255, 255)', look)
      assert.deepEqual(errors, [])
      await page.context().close()
    }
  }
})

test('a score is printed as ink on white paper in every look', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const look of ['Label', 'Riso']) {
    await openOptions(page)
    await page.getByRole('radio', { name: look }).check()
    await unfold(page, 'Colour and paper')
    await page.getByRole('radio', { name: 'Cream' }).check()
    await page.keyboard.press('Escape')
    await page.emulateMedia({ media: 'print' })
    assert.deepEqual(
      await page.evaluate(() => {
        const sheet = document.querySelector('.page')
        if (!sheet) throw new Error('The page has no paper')
        const paper = getComputedStyle(sheet)
        const body = getComputedStyle(document.body)
        return {
          paper: paper.backgroundColor,
          shadow: paper.boxShadow,
          ground: `${body.backgroundColor} ${body.backgroundImage}`,
          bars: [...document.querySelectorAll('.bar, .status')].filter((bar) =>
            bar.checkVisibility(),
          ).length,
        }
      }),
      {
        paper: 'rgb(255, 255, 255)',
        shadow: 'none',
        ground: 'rgb(255, 255, 255) none',
        bars: 0,
      },
      look,
    )
    await page.emulateMedia({ media: 'screen' })
  }
  assert.deepEqual(errors, [])
})

test('an open score’s part of Options offers what its menu in the library does under its six lines, but Select and Delete, and the app’s part has nothing of the score', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  const lines = () => page.getByRole('menuitem').allTextContents()
  const line = (name: string) => page.getByRole('menuitem', { name })
  assert.deepEqual(await lines(), [
    'Share a link',
    'Export…',
    'Duplicate',
    'Turn into…',
    'Add to a list…',
    'Select',
    'Delete',
  ])
  await line('Export…').click()
  assert.deepEqual(await lines(), [
    'Save a copy',
    'Export MusicXML',
    'Export MIDI',
    'Export PDF',
    'Back',
  ])
  await line('Back').click()
  await line('Turn into…').click()
  assert.deepEqual(await lines(), [
    'Change to recorder',
    'Change to guitar',
    'Part as a new score',
    'Make a song',
    'Back',
  ])
  await page.keyboard.press('Escape')
  await openSample(page, 'Ode to Joy')
  await openFrom(page, 'Options')
  const menu = page.getByRole('tabpanel', { name: 'This score' })
  // What holds more shows it in the buttons' own place, as the menu does.
  const shown = () =>
    menu.locator('.actions button').filter({ visible: true }).allTextContents()
  assert.deepEqual(await shown(), [
    'Transpose',
    'Share a link',
    'Export…',
    'Duplicate',
    'Turn into…',
    'Issues None',
  ])
  const placed = () => menu.locator('.done-with').boundingBox()
  const before = await placed()
  await menu.getByRole('button', { name: 'Export…' }).click()
  assert.deepEqual(await shown(), [
    'Save a copy',
    'MusicXML',
    'MIDI',
    'PDF',
    'Back',
  ])
  assert.deepEqual(await placed(), before)
  await menu.getByRole('button', { name: 'Back' }).click()
  await menu.getByRole('button', { name: 'Turn into…' }).click()
  assert.deepEqual(await shown(), [
    'Part as a new score',
    'Make a song',
    'Back',
  ])
  assert.deepEqual(await placed(), before)
  await menu.getByRole('button', { name: 'Back' }).click()
  const instruments = menu.getByRole('group', { name: 'Instrument' })
  assert.deepEqual(await instruments.getByRole('button').allTextContents(), [
    'Piano',
    'Recorder',
    'Guitar',
  ])
  assert.equal(
    await instruments.getByRole('button', { pressed: true }).textContent(),
    'Piano',
  )
  // While viewing, a change is refused, and the panel says so itself. A
  // dimmed answer is still pressed, to be told why.
  await instruments
    .getByRole('button', { name: 'Guitar' })
    .click({ force: true })
  await page
    .getByRole('dialog', { name: 'Options' })
    .getByRole('status')
    .getByText(/E to edit/)
    .waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await openFrom(page, 'Options')
  await instruments.getByRole('button', { name: 'Recorder' }).click()
  // A part that can't be changed whole is asked what to take of it instead.
  const part = page.getByRole('dialog', { name: 'Part as a new score' })
  assert.equal(await part.getByLabel('Instrument').inputValue(), 'recorder')
  await openOptions(page)
  assert.deepEqual(await popoversOpen(page), [
    { name: 'Options', isUnder: true },
  ])
  const app = page.getByRole('tabpanel', { name: 'Gakufu' })
  // Each row by its name, under the names of the groups.
  const names = app
    .locator(
      'legend, .setting:not(.build) > span:first-child, summary > span:first-child',
    )
    .filter({ visible: true })
  assert.deepEqual(await names.allTextContents(), [
    'Look',
    'Light or dark',
    'Music size',
    'On every score',
    'Measure numbers',
    'Small 8 on the clef',
    'Syncing',
    'Colour and paper',
    'Keys and mouse',
    'Gakufu',
    'Source',
    'Licences',
  ])
  // A switch of the open score's would be one more here: a new one that is
  // the app's own is counted in.
  const switches = app.getByRole('switch')
  const ofTheApp = 'The app’s part of Options has another count of switches'
  assert.equal(await switches.count(), 2, ofTheApp)
  // What only who has keys needs is folded.
  await unfoldKeys(page)
  assert.equal(await switches.count(), 7, ofTheApp)
  assert.deepEqual(errors, [])
})

test('Options opens on the part of what is open, each part a tab that the keys go to, and going from one to the other moves nothing outside them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await openWithKeys(page, 'Options')
  const options = page.getByRole('dialog', { name: 'Options' })
  const part = (name: string) => options.getByRole('tabpanel', { name })
  assert.deepEqual(await options.getByRole('tab').allTextContents(), [
    'This score',
    'Gakufu',
  ])
  assert.equal(await focusedName(page), 'This score')
  const places = () =>
    options.evaluate((panel) =>
      [panel, ...panel.querySelectorAll('[role=tab], footer')].map((one) => {
        const { left, right, top, bottom } = one.getBoundingClientRect()
        return [left, right, top, bottom]
      }),
    )
  const before = await places()
  for (const [key, shown, hidden] of [
    ['ArrowRight', 'Gakufu', 'This score'],
    ['ArrowRight', 'This score', 'Gakufu'],
    ['End', 'Gakufu', 'This score'],
    ['Home', 'This score', 'Gakufu'],
    ['ArrowLeft', 'Gakufu', 'This score'],
  ] as const) {
    await page.keyboard.press(key)
    assert.equal(await focusedName(page), shown, key)
    await part(shown).waitFor()
    assert.equal(await part(hidden).count(), 0, key)
  }
  assert.deepEqual(await places(), before)
  // Tab goes past the cross into the part in sight, and round from the foot.
  await page.keyboard.press('Tab')
  assert.equal(await focusedName(page), 'Close')
  await page.keyboard.press('Tab')
  assert.equal(await focusedName(page), 'Label')
  await options.getByRole('button', { name: 'Tools' }).focus()
  await page.keyboard.press('Tab')
  assert.equal(await focusedName(page), 'Gakufu')
  await page.keyboard.press('Escape')
  await openFrom(page, 'Options')
  await part('This score').waitFor()
  assert.deepEqual(errors, [])
})

test('the library’s Options has the app’s part alone, and at its end the one way to the source', async () => {
  const { page, errors } = await openApp()
  const atSource = page.getByRole('link', { name: 'Source' })
  const label = page.getByRole('complementary', {
    name: 'This copy of Gakufu',
  })
  assert.equal(await label.getByRole('link').count(), 0)
  assert.equal(await label.getByRole('button').count(), 1)
  await openFrom(page, 'Options')
  const options = page.getByRole('dialog', { name: 'Options' })
  assert.equal(await options.getByRole('tab').count(), 0)
  await options.getByRole('group', { name: 'Look' }).waitFor()
  const [build = '', ...others] = await options
    .locator('.about :is(button, a)')
    .filter({ visible: true })
    .allTextContents()
  assert.match(build, /^Build dev\b/)
  assert.deepEqual(others, ['Source', 'Licences'])
  assert.deepEqual(
    await atSource.evaluate((way) =>
      ['href', 'target', 'rel'].map((name) => way.getAttribute(name)),
    ),
    ['https://github.com/stdlo/gakufu', '_blank', 'noopener'],
  )
  assert.deepEqual(errors, [])
})

test('a press on the build opens what changed, and Escape gives the keyboard back', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const pressing = page.getByRole('button', { name: 'Pressing dev' })
  await pressing.focus()
  await page.keyboard.press('Enter')
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByText('This is build dev').waitFor()
  await changes.getByRole('listitem').first().waitFor()
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  assert.equal(
    await pressing.evaluate((label) => label === document.activeElement),
    true,
  )
  // From the foot of Options it opens in its place, and closed it gives the
  // keyboard to the button of Options.
  await page.getByRole('button', { name: 'Options' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'build dev' }).focus()
  await page.keyboard.press('Enter')
  await changes.getByRole('listitem').first().waitFor()
  assert.deepEqual(
    (await popoversOpen(page)).map(({ name }) => name),
    ['What changed'],
  )
  const [stands, options] = await Promise.all([
    changes.boundingBox(),
    page.getByRole('button', { name: 'Options' }).boundingBox(),
  ])
  assert.ok(stands && options)
  assert.ok(Math.abs(stands.x + stands.width - options.x - options.width) < 1)
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  assert.equal(await focusedName(page), 'Options')
  assert.deepEqual(errors, [])
})

// The list of what changed as the build made it.
async function builtList(): Promise<Changelog> {
  const folder = join(builtApp(), 'later/changelog')
  const [file = ''] = await readdir(folder)
  return JSON.parse(await readFile(join(folder, file), 'utf8'))
}

// Opens the library in a browser where these builds ran.
async function openAfter(ran: Ran): Promise<Page> {
  const page = await (await newContext()).newPage()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(address)
  await page.evaluate(
    (kept) => localStorage.setItem('gakufu.build', kept),
    JSON.stringify(ran),
  )
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return page
}

// A list of three days, with a build that was live on each, and a release.
const THREE_DAYS: Changelog = {
  releases: [
    {
      name: 'Unreleased',
      kinds: [
        { name: 'Playing', changes: [{ text: 'The third.', broughtBy: 2 }] },
        { name: 'On a phone', changes: [{ text: 'Second.', broughtBy: 1 }] },
      ],
    },
    {
      name: '1.0.0',
      kinds: [
        { name: 'Playing', changes: [{ text: 'The first.', broughtBy: 0 }] },
      ],
    },
  ],
  bringers: [
    { name: 'first00', at: Date.UTC(2020, 5, 10, 12) / 1000, after: [] },
    { name: 'second0', at: Date.UTC(2020, 5, 20, 12) / 1000, after: [0] },
    { name: 'third00', at: Date.UTC(2020, 5, 30, 12) / 1000, after: [1] },
  ],
  builds: [
    {
      name: 'third00',
      at: Date.UTC(2020, 5, 30, 12) / 1000,
      lastChange: 'third00',
    },
    {
      name: 'second0',
      at: Date.UTC(2020, 5, 20, 12) / 1000,
      lastChange: 'second0',
    },
    {
      name: 'first00',
      at: Date.UTC(2020, 5, 10, 12) / 1000,
      lastChange: 'first00',
    },
  ],
}

// Opens what changed with that list, in a browser where a build ran before.
async function openThreeDays(before?: Build) {
  const page = before
    ? await openAfter({ newest: before, isOpened: false })
    : (await openApp()).page
  await page.route('**/later/changelog/*', (route) =>
    route.fulfill({ json: THREE_DAYS }),
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: /^Pressing dev/ }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByRole('listitem').first().waitFor()
  return {
    page,
    changes,
    since: changes.getByLabel('New since'),
    lines: () => changes.getByRole('listitem').allTextContents(),
  }
}

// What a list says that it is counted from.
async function countedFrom(since: Locator): Promise<string> {
  return since.locator('option:checked').innerText()
}

test('what is new since the build before is marked until the list is opened, which has it and nothing else', async () => {
  const [oldest] = (await builtList()).bringers
  assert.ok(oldest)
  const page = await openAfter({
    newest: { at: oldest.at, lastChange: oldest.name },
    isOpened: false,
  })
  const marked = page.getByRole('button', { name: /^Pressing dev, .*, new$/ })
  await marked.waitFor()
  // A visit that doesn't open the list leaves the mark.
  await page.reload()
  await marked.click()
  await page.locator('.news').first().waitFor({ state: 'detached' })

  // The next visit has no mark, and the list still has what was new.
  const second = THREE_DAYS.builds[1]
  assert.ok(second)
  const { lines, since, page: other } = await openThreeDays(second)
  assert.deepEqual(await lines(), ['The third.'])
  await other.reload()
  await other.getByRole('button', { name: /^Pressing dev/ }).click()
  await since.waitFor()
  assert.deepEqual(await lines(), ['The third.'])
  assert.match(await countedFrom(since), /^Jun 20, 2020, .* · second0$/)
  assert.equal(await other.locator('.news').count(), 0)
})

test('what is new can be counted from another day or build, or be everything, until the list is closed', async () => {
  const { page, changes, since, lines } = await openThreeDays()
  // With no build before, it is what came on the last day.
  assert.equal(await countedFrom(since), 'Jun 30, 2020')
  assert.deepEqual(await lines(), ['The third.'])
  const names = await since.getByRole('option').allInnerTexts()
  // But for the times of day, which go by where the test runs.
  assert.deepEqual(
    names.map((name) => name.replace(/, [^,]* ·/, ',')),
    [
      'Jun 30, 2020',
      'Jun 20, 2020',
      'Jun 20, 2020, second0',
      'Jun 10, 2020',
      'Jun 10, 2020, first00',
      'Everything',
    ],
  )

  await since.selectOption(names[4] ?? '')
  assert.deepEqual(await lines(), ['Second.', 'The third.'])

  // Everything is by day, those of a release a step under its name, below the
  // days of what no release has yet.
  await since.selectOption('Everything')
  assert.deepEqual(await lines(), ['The third.', 'Second.', 'The first.'])
  const headings = (level: number) =>
    changes.getByRole('heading', { level }).allTextContents()
  assert.deepEqual(await headings(3), ['Jun 30, 2020', 'Jun 20, 2020', '1.0.0'])
  assert.deepEqual(await headings(4), ['Playing', 'On a phone', 'Jun 10, 2020'])
  assert.deepEqual(await headings(5), ['Playing'])

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Pressing dev/ }).click()
  await since.waitFor()
  assert.equal(await countedFrom(since), 'Jun 30, 2020')
})

test('nothing is marked new on a first visit, in a build older than the last, or where the browser keeps nothing, and the list has the last day', async () => {
  const later = { at: 4_000_000_000, lastChange: 'later00' }
  const first = await (await newContext()).newPage()
  const keepsNothing = await (await newContext()).newPage()
  await keepsNothing.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Denied', 'SecurityError')
      },
    }),
  )
  for (const page of [first, keepsNothing]) await page.goto(address)
  const older = await openAfter({ newest: later, isOpened: false })
  for (const page of [first, keepsNothing, older]) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: /^Pressing dev/ }).click()
    const since = page.getByLabel('New since')
    await since.waitFor()
    assert.equal(
      await countedFrom(since),
      await since.getByRole('option').first().innerText(),
    )
    assert.equal(await page.locator('.news').count(), 0)
  }
})

test('a button turned on looks turned on with the pointer still over it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const ground = (name: string) =>
    page
      .getByRole('button', { name })
      .evaluate((button) => getComputedStyle(button).backgroundColor)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Notes', exact: true }).click()
  // It has the mode's colour, as the mode's block on the status line has.
  const block = page.locator('.status .mode')
  assert.equal(
    await ground('Notes'),
    await block.evaluate((word) => getComputedStyle(word).backgroundColor),
  )
  assert.deepEqual(errors, [])
})

// What is pressed with a pointer and is no field: a button, a fold, a link
// of the app, a choice of a setting, a picture of a menu, and a line of Find.
const PRESSED =
  'button, summary, a[href^="#"], :is(.segmented, .pictures) > label, .tile, .found li'

// The names of the controls in sight in a part of the page that look the
// same held down as with the pointer over them. A dimmed one is left out,
// since it is not pressed, and so is the choice that is made already. Of a list
// of hundreds the first few say it for all.
async function heldAsHovered(
  page: Page,
  part: string,
  most = Infinity,
): Promise<string[]> {
  const same: string[] = []
  const controls = await page.$$(
    `${part} :is(${PRESSED}):not(:disabled, [aria-disabled="true"], :has(input:checked))`,
  )
  for (const control of controls.slice(0, most)) {
    if (!(await control.isVisible())) continue
    await control.scrollIntoViewIfNeeded()
    const box = await control.boundingBox()
    if (!box) continue
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const isOnTop = await control.evaluate(
      (element, { x, y }) => element.contains(document.elementFromPoint(x, y)),
      at,
    )
    if (!isOnTop) continue
    // How it is drawn, with all that is in it. A row is drawn by its item.
    const drawn = () =>
      control.evaluate((element) =>
        [
          (element.localName === 'a' && element.closest('li')) || element,
          ...element.querySelectorAll('*'),
        ]
          .map((part) => {
            const style = getComputedStyle(part)
            return [
              style.backgroundColor,
              style.boxShadow,
              style.translate,
              style.color,
              style.borderColor,
            ].join()
          })
          .join(),
      )
    await page.mouse.move(at.x, at.y)
    const hovered = await drawn()
    await page.mouse.down()
    const held = await drawn()
    // Let go beside it, which presses nothing.
    await page.mouse.move(at.x, box.y - 1)
    await page.mouse.up()
    if (held === hovered) {
      same.push(
        await control.evaluate(
          (element) =>
            `${element.localName} ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim()}`,
        ),
      )
    }
  }
  return same
}

test('in every look, light and dark, what is held down differs from what the pointer is over: a button, a fold, a row, a choice, a picture of a menu, and a line of Find', async () => {
  const worn: Record<string, string>[] = [
    { look: 'label', theme: 'light' },
    { look: 'material', theme: 'light' },
    { look: 'material', theme: 'dark' },
    { look: 'riso' },
    { look: 'sheer', sheer: 'vellum', theme: 'light' },
    { look: 'sheer', sheer: 'glass', theme: 'dark' },
  ]
  for (const settings of worn) {
    const { page, errors } = await openWith(settings, {
      viewport: { width: 1440, height: 900 },
    })
    // Each with the part of the page it is in.
    const same: string[] = []
    const look = async (part: string, most?: number) => {
      const found = await heldAsHovered(page, part, most)
      same.push(...found.map((control) => `${part}: ${control}`))
    }
    await look('.library')
    await openFrom(page, 'Options')
    await look('#options')
    await page.keyboard.press('Escape')
    await openSample(page, 'Ode to Joy')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await look('.editor .bar')
    await openFrom(page, 'Marks')
    await look('#menu-marks')
    await page.keyboard.press('Escape')
    await page.keyboard.press(':')
    await page.locator('.found li').first().waitFor()
    await look('.found', 3)
    assert.deepEqual(same, [], JSON.stringify(settings))
    assert.deepEqual(errors, [])
    await page.context().close()
  }
})

test('on a phone the Options button over a score is a sign that is seen while Options is open, in Label and Riso, light and dark', async () => {
  for (const [look, theme] of [
    ['label', 'light'],
    ['label', 'dark'],
    ['riso', 'light'],
  ] as const) {
    const { page, errors } = await openWith({ look, theme }, PHONE)
    await openSample(page, 'Ode to Joy')
    const opener = page.locator('.options-opener')
    await opener.tap()
    await page.getByRole('dialog', { name: 'Options' }).waitFor()
    // How far apart the sign and its ground are, by the measure of the web's
    // guidelines: 3 to 1 is the least for a sign.
    const apart = await opener.evaluate((button) => {
      const { color, backgroundColor } = getComputedStyle(button)
      const light = (rgb: string) =>
        (rgb.match(/\d+/g) ?? [])
          .slice(0, 3)
          .map((part) => Number(part) / 255)
          .map((part) =>
            part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
          )
          .reduce(
            (sum, part, at) => sum + part * ([0.2126, 0.7152, 0.0722][at] ?? 0),
            0.05,
          )
      const [more, less] = [light(color), light(backgroundColor)].toSorted(
        (a, b) => b - a,
      )
      return (more ?? 0) / (less ?? 1)
    })
    assert.ok(apart >= 3, `${look}, ${theme}: ${apart}`)
    assert.deepEqual(errors, [])
    await page.context().close()
  }
})

// What on the page has the hand for a pointer and is no link that leaves the
// app.
function handed(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter(
        (element) =>
          getComputedStyle(element).cursor === 'pointer' &&
          !element.closest('a:not([href^="#"])'),
      )
      .map(
        (element) =>
          `${element.localName} ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim()}`,
      ),
  )
}

test('a button that is a word of a line is underlined, with nothing of a button drawn round it, in every look', async () => {
  const { page, errors } = await openApp()
  for (const look of LOOKS) {
    await page.evaluate(
      (chosen) => localStorage.setItem('gakufu.settings', chosen),
      JSON.stringify({ look }),
    )
    await page.reload()
    await page.locator(`:root[data-look=${look}]`).waitFor()
    await openFrom(page, 'Import')
    for (const name of ['Sync', 'open a folder']) {
      const drawn = await page
        .getByRole('button', { name, exact: true })
        .evaluate((button) => {
          const style = getComputedStyle(button)
          return [
            style.textDecorationLine,
            style.borderTopWidth,
            style.boxShadow,
            style.backgroundColor,
          ]
        })
      const expected = ['underline', '0px', 'none', 'rgba(0, 0, 0, 0)']
      assert.deepEqual(drawn, expected, `${name}, ${look}`)
    }
  }
  assert.deepEqual(errors, [])
})

test('the pointer is the arrow on everything that is pressed, and the hand on a link that leaves the app', async () => {
  const { page, errors } = await openApp()
  await openFrom(page, 'Options')
  assert.deepEqual(await handed(page), [])
  const pointerOn = (name: string) =>
    page
      .getByRole('link', { name })
      .first()
      .evaluate((link) => getComputedStyle(link).cursor)
  assert.equal(await pointerOn('Licences'), 'pointer')
  assert.equal(await pointerOn('Ode to Joy'), 'default')
  await page.keyboard.press('Escape')
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await openFrom(page, 'Marks')
  assert.deepEqual(await handed(page), [])
  assert.deepEqual(errors, [])
})

test('the status line says what the button under the pointer does, with its key, and why a dimmed one does nothing, and the key hints again once the pointer is off it', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const status = page.locator('.status')
  const music = page.locator('.systems .system').first()
  await music.hover()
  const hints = await status.locator('.hints').textContent()
  await page.getByRole('button', { name: 'Undo', exact: true }).hover()
  assert.equal(
    await status.locator('.described').textContent(),
    'Undo (Ctrl+Z or U)',
  )
  assert.equal(await status.locator('.hints').isVisible(), false)
  // A rest is written in Notes alone, and its tool is dimmed elsewhere.
  await page
    .getByRole('button', { name: 'Rest', exact: true })
    .hover({ force: true })
  assert.equal(
    await status.locator('.described').textContent(),
    'Rest (0), in Notes',
  )
  await music.hover()
  assert.equal(await status.locator('.described').count(), 0)
  assert.equal(await status.locator('.hints').textContent(), hints)
  assert.deepEqual(errors, [])
})

test('what is pointed at takes the place of a notice on the status line while the pointer is there, moves nothing, and gives way to what the next key or press is told', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const status = page.locator('.status')
  const notice = status.locator('.notice')
  const offer = status.getByRole('button')
  const described = status.locator('.described')
  const drawn = () => notice.evaluate((said) => getComputedStyle(said).opacity)
  await page.locator('.systems .system').first().hover()
  await page.keyboard.press('r')
  await notice.getByText('Not in Edit: R is').waitFor()
  const place = [await status.boundingBox(), await offer.boundingBox()]

  await page.getByRole('button', { name: 'Tie', exact: true }).hover()
  await described.getByText('Tie (T)', { exact: true }).waitFor()
  assert.equal(await drawn(), '0')
  assert.deepEqual(
    [await status.boundingBox(), await offer.boundingBox()],
    place,
  )
  // A key is answered with the mouse left where it was.
  await page.keyboard.press('r')
  await described.waitFor({ state: 'detached' })
  assert.equal(await drawn(), '1')

  const rest = page.getByRole('button', { name: 'Rest', exact: true })
  await rest.hover({ force: true })
  await described.getByText('Rest (0), in Notes').waitFor()
  await page.mouse.down()
  await page.mouse.up()
  await described.waitFor({ state: 'detached' })
  assert.equal(await drawn(), '1')
  assert.deepEqual(errors, [])
})

test('where there is no status line, a button that is a sign alone says its name to a mouse, and its key where it has one: in the library, a list, a song, and the tools', async () => {
  const { page, errors } = await openApp()
  const said = page.locator('.pointed-at')
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  const pointsAt = async (role: 'button' | 'link', name: string) => {
    await page.getByRole(role, { name, exact: true }).hover({ force: true })
    await said.waitFor()
    const box = await said.boundingBox()
    assert.ok(box && box.x >= 0 && box.x + box.width <= width, name)
    assert.ok(box.y >= 0 && box.y + box.height <= height, name)
    return said.innerText()
  }
  assert.equal(await pointsAt('button', 'Help'), 'Help (?)')
  assert.equal(
    await pointsAt('button', 'More for Ode to Joy'),
    'More for Ode to Joy',
  )
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Sunday')
  await page.getByRole('button', { name: 'Make a list' }).click()
  const back = 'Back to the library'
  assert.equal(await pointsAt('link', back), back)

  await dropFile(page, 'song.chopro', '{title: Sung}\n[C]La [G]la')
  await page.getByRole('heading', { name: 'Sung', level: 1 }).waitFor()
  assert.equal(await pointsAt('button', 'Undo'), 'Undo (U or Ctrl+Z)')
  assert.equal(await pointsAt('button', 'Play'), 'Play (Space)')

  // The round button is at the foot, where the words stand over it.
  await page.goto(`${address}#/tools/record`)
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  assert.equal(await pointsAt('link', 'Back'), 'Back')
  assert.equal(await pointsAt('button', 'Options'), 'Options (Ctrl+,)')
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Record', exact: true })
    .hover()
  await said.getByText('Record', { exact: true }).waitFor()
  const words = await said.boundingBox()
  assert.ok(words && words.y + words.height <= height)
  assert.deepEqual(errors, [])
})

test('select all takes nothing of the app for text, and all of what is typed in a field, and Help’s lines can be selected', async () => {
  const { page, errors } = await openApp()
  await page.keyboard.press('Control+A')
  assert.equal(await page.evaluate(() => String(getSelection())), '')
  const box = page.getByRole('searchbox', { name: 'Search the library' })
  await box.fill('ode')
  await page.keyboard.press('Control+A')
  assert.deepEqual(
    await box.evaluate((field: HTMLInputElement) => [
      field.selectionStart,
      field.selectionEnd,
    ]),
    [0, 3],
  )
  await openFrom(page, 'Help')
  const line = page.locator('#help .popover-body p').first()
  await line.waitFor()
  assert.equal(
    await line.evaluate((words) => getComputedStyle(words).userSelect),
    'text',
  )
  assert.deepEqual(errors, [])
})

test('the bar of what scrolls is thin and in the look’s ink, light and dark', async () => {
  const { page, errors } = await openApp()
  const bar = () =>
    page.evaluate(() => {
      const { scrollbarWidth, scrollbarColor } = getComputedStyle(
        document.documentElement,
      )
      return { scrollbarWidth, scrollbarColor }
    })
  assert.deepEqual(await bar(), {
    scrollbarWidth: 'thin',
    scrollbarColor:
      'color(srgb 0.0823529 0.0823529 0.0784314 / 0.45) rgba(0, 0, 0, 0)',
  })
  await openFrom(page, 'Options')
  await answer(page, 'Light or dark', 'Dark')
  assert.deepEqual(await bar(), {
    scrollbarWidth: 'thin',
    scrollbarColor:
      'color(srgb 0.921569 0.909804 0.882353 / 0.45) rgba(0, 0, 0, 0)',
  })
  assert.deepEqual(errors, [])
})

// The ground of the page and the colour of the browser's bar as the page's
// head alone paints them: with nothing of the app fetched but the page.
async function paintedFirst(page: Page) {
  await page.route('**/*', (route) =>
    route.request().resourceType() === 'document'
      ? route.continue()
      : route.abort(),
  )
  await page.reload()
  const painted = await page.evaluate(() => ({
    ground: getComputedStyle(document.documentElement).backgroundColor,
    bar: document.querySelector<HTMLMetaElement>(
      'meta[name=theme-color]:not([media])',
    )?.content,
  }))
  await page.unroute('**/*')
  return painted
}

test('a start paints the ground and the bar of the look last worn before anything of the app is fetched, in every look, light and dark', async () => {
  const worn: [Record<string, string>, { ground: string; bar: string }][] = [
    [
      { look: 'label', theme: 'light' },
      { ground: 'rgb(221, 219, 208)', bar: '#eceae1' },
    ],
    [
      { look: 'label', theme: 'dark' },
      { ground: 'rgb(9, 9, 9)', bar: '#0f0f0e' },
    ],
    [
      { look: 'material', theme: 'light' },
      { ground: 'rgb(255, 233, 229)', bar: '#ffe9e5' },
    ],
    [
      { look: 'material', theme: 'dark' },
      { ground: 'rgb(19, 13, 11)', bar: '#221715' },
    ],
    [{ look: 'riso' }, { ground: 'rgb(241, 234, 217)', bar: '#fcf8ee' }],
    [
      { look: 'sheer', sheer: 'vellum', theme: 'light' },
      { ground: 'rgb(225, 223, 213)', bar: '#efede5' },
    ],
    [
      { look: 'sheer', sheer: 'glass', theme: 'dark' },
      { ground: 'rgb(11, 11, 10)', bar: '#121211' },
    ],
  ]
  for (const [settings, first] of worn) {
    const { page, errors } = await openWith(settings)
    assert.deepEqual(await paintedFirst(page), first, JSON.stringify(settings))
    // Once the app is in, the ground is the stylesheet's again.
    await page.reload()
    await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
    assert.equal(
      await page.evaluate(() => document.documentElement.style.backgroundColor),
      '',
      JSON.stringify(settings),
    )
    assert.deepEqual(errors, [])
    await page.context().close()
  }
})

test('a ground kept while the page followed the system is left to the browser once the system’s scheme is the other one', async () => {
  const { page, errors } = await openWith(
    { look: 'label' },
    { colorScheme: 'dark' },
  )
  await page.locator(':root[data-dark]').waitFor()
  assert.deepEqual(await paintedFirst(page), {
    ground: 'rgb(9, 9, 9)',
    bar: '#0f0f0e',
  })
  await page.emulateMedia({ colorScheme: 'light' })
  assert.deepEqual(await paintedFirst(page), {
    ground: 'rgba(0, 0, 0, 0)',
    bar: '',
  })
  assert.deepEqual(errors, [])
  await page.context().close()
})

test('the installed window starts on the ground and under the bar of Label in the light, the one pair of colours a manifest can name', async () => {
  const { page } = await openWith({ look: 'label', theme: 'light' })
  const label = await page.evaluate(() => {
    const worn = getComputedStyle(document.documentElement)
    return {
      background_color: worn.getPropertyValue('--desk').trim(),
      theme_color: worn.getPropertyValue('--chrome').trim(),
    }
  })
  const manifest = await page.evaluate(async () => {
    const fetched = await fetch('manifest.webmanifest')
    const { background_color, theme_color } = await fetched.json()
    return { background_color, theme_color }
  })
  assert.deepEqual(manifest, label)
  assert.deepEqual(label, {
    background_color: '#dddbd0',
    theme_color: '#eceae1',
  })
  await page.context().close()
})
