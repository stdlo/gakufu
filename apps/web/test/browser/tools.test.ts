// The tuner, the metronome, and the chords, and what is under them while they
// are open.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import {
  chooseInWindow,
  microphoneByTheSpeakers,
  newRecorderScore,
  openApp,
  openSample,
  settled,
  startFromMicrophone,
  stopClockIn,
} from './editorPage.ts'
import { savedScore } from './savedScore.ts'
import { button, paste } from './songPage.ts'

// Goes to an address of the app from where it is, as a link does.
async function goTo(page: Page, hash: string): Promise<void> {
  await page.evaluate((to) => {
    location.hash = to
  }, hash)
}

// Chooses a line of the menu that “Tools” opens with a mouse.
async function chooseTool(page: Page, tool: string): Promise<void> {
  await button(page, 'Tools').filter({ visible: true }).click()
  await page
    .getByRole('menu', { name: 'Tools' })
    .getByText(tool, { exact: true })
    .click()
}

// The app at a tool, whose microphone hears what `standIn.play` plays and what
// the speakers do, once `standIn.allow` has answered for the user.
async function openTool(tool: 'tuner' | 'metronome') {
  const opened = await openApp(microphoneByTheSpeakers)
  await goTo(opened.page, `#/tools/${tool}`)
  await button(opened.page, 'Start').waitFor()
  return opened
}

async function startTuner(page: Page): Promise<void> {
  await button(page, 'Start').click()
  await page.getByText('Allow the microphone.').waitFor()
  await page.evaluate(() => window.standIn.allow())
  await page.getByText('Play a string.').waitFor()
}

// Plays a tone into the microphone for some seconds, once the last is over.
async function play(page: Page, hertz: number, seconds: number): Promise<void> {
  await page
    .locator('.tuner-face[data-sounding]')
    .waitFor({ state: 'detached' })
  await page.evaluate(
    ([pitch, length]) => {
      const { audio, play: sound } = window.standIn
      const now = audio?.currentTime ?? 0
      sound(pitch, now, now + length)
    },
    [hertz, seconds] as const,
  )
}

// Waits until the tuner says something.
async function says(page: Page, word: string): Promise<void> {
  await page.getByRole('status').filter({ hasText: word }).waitFor()
}

async function microphonesOpen(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      window.standIn.tracks.filter(({ readyState }) => readyState === 'live')
        .length,
  )
}

test('a score that the tools are opened over is there as it was: its place, what is selected, and what can be undone', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 700, height: 420 })
  await openSample(page, 'Ode to Joy')
  const sheet = page.locator('.sheet')
  const original = await savedScore(page, 'Ode to Joy')
  for (const key of ['e', 'n', 'g', 'Escape']) await page.keyboard.press(key)
  await sheet.evaluate((element) => {
    element.scrollTop = 200
  })
  await settled(page)
  const selected = () =>
    page.locator('.overlay').evaluate((overlay) => overlay.innerHTML)
  const before = await selected()
  const at = await sheet.evaluate(({ scrollTop }) => scrollTop)
  assert.ok(at > 100)
  const written = await savedScore(page, 'Ode to Joy')
  assert.notDeepEqual(written, original)

  await goTo(page, '#/tools/metronome')
  await button(page, 'Start').waitFor()
  assert.equal(await page.title(), 'Metronome · Gakufu')
  // No key is the score's meanwhile.
  await page.keyboard.press('Delete')
  await page.keyboard.press('u')
  await page.getByRole('link', { name: 'Back' }).click()
  await button(page, 'Start').waitFor({ state: 'detached' })

  assert.equal(await page.title(), 'Ode to Joy · Gakufu')
  assert.equal(await sheet.evaluate(({ scrollTop }) => scrollTop), at)
  assert.equal(await selected(), before)
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), written)
  await page.keyboard.press('u')
  await settled(page)
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), original)
  assert.deepEqual(errors, [])
})

test('“Tools” on the library’s top line has them in a menu for a mouse and opens their screen for a finger, and Back is the library again', async () => {
  const { page, errors } = await openApp()
  const library = page.url()
  await chooseTool(page, 'Chords')
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  assert.equal(await page.title(), 'Chords · Gakufu')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(page.url(), library)
  assert.deepEqual(errors, [])

  const phone = await (
    await newContext({ hasTouch: true, isMobile: true })
  ).newPage()
  await phone.goto(address)
  await libraryListed(phone)
  await button(phone, 'Tools').tap()
  await button(phone, 'Start').waitFor()
  assert.equal(await phone.title(), 'Tuner · Gakufu')
})

test('a tool in a window has its keys while it is pressed or has just opened, and every other key is the score’s', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await openSample(page, 'Ode to Joy')
  await button(page, 'Options').click()
  await chooseTool(page, 'Metronome')
  const metronome = page.getByRole('complementary', { name: 'Metronome' })
  const start = metronome.getByRole('button', { name: 'Start' })
  const stop = metronome.getByRole('button', { name: 'Stop' })
  await start.waitFor()
  await page.keyboard.press('Space')
  await stop.waitFor()
  await page.keyboard.press('e')
  await button(page, 'Edit').and(page.locator('[aria-pressed=true]')).waitFor()

  // A press on the page gives the score its Space again.
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  await page.keyboard.press('Space')
  await page.locator('.playhead:visible').waitFor()
  await stop.waitFor()
  await page.keyboard.press('Space')
  await metronome.getByText('beats a minute').click()
  await page.keyboard.press('Space')
  await start.waitFor()
  assert.deepEqual(errors, [])
})

test('a tool in a window goes on as the score under it is left, has the whole screen from its menu, and closes with its cross', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  const metronome = page.getByRole('complementary', { name: 'Metronome' })
  await chooseTool(page, 'Metronome')
  await metronome.getByRole('button', { name: 'Start' }).click()
  await openSample(page, 'Ode to Joy')
  await metronome.getByRole('button', { name: 'Stop' }).waitFor()
  await metronome.getByRole('button', { name: 'Hide' }).click()
  await metronome.waitFor({ state: 'detached' })

  await button(page, 'Options').click()
  await chooseTool(page, 'Tuner')
  const tuner = page.getByRole('complementary', { name: 'Tuner' })
  await tuner.getByRole('button', { name: 'Settings' }).click()
  await tuner.getByRole('menuitem', { name: 'Over the whole screen' }).click()
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  assert.equal(await page.title(), 'Tuner · Gakufu')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.locator('.sheet').waitFor()
  assert.equal(await page.locator('.window').count(), 0)
  assert.deepEqual(errors, [])
})

test('the bar of every tool has all the tools’ names and Options whole, with Options at its end, down to the narrowest phone, in every look', async () => {
  const looks = ['label', 'material', 'riso', 'sheer']
  const devices = [
    { widths: [1280, 820], options: {} },
    { widths: [820, 390, 320], options: { hasTouch: true, isMobile: true } },
  ]
  for (const { widths, options } of devices) {
    const page = await (await newContext(options)).newPage()
    for (const look of looks) {
      await page.goto(address)
      await libraryListed(page)
      await page.evaluate((chosen) => {
        localStorage.setItem(
          'gakufu.settings',
          JSON.stringify({ look: chosen }),
        )
      }, look)
      await page.reload()
      await page.locator(`:root[data-look=${look}]`).waitFor()
      for (const tool of ['tuner', 'metronome', 'chords', 'record']) {
        await goTo(page, `#/tools/${tool}`)
        const names = page
          .getByRole('group', { name: 'Tools' })
          .getByRole('button')
        await names.first().waitFor()
        for (const width of widths) {
          await page.setViewportSize({ width, height: 844 })
          const at = `${tool}, ${look}, ${width} wide`
          const box = await button(page, 'Options')
            .filter({ visible: true })
            .boundingBox()
          const end = width - (box ? box.x + box.width : 0)
          assert.ok(end >= 0 && end < 24, `${at}: ${end}`)
          const cut = await names.evaluateAll((buttons) =>
            buttons
              .filter((name) => name.scrollWidth > name.clientWidth)
              .map((name) => name.textContent),
          )
          assert.deepEqual(cut, [], at)
        }
      }
    }
  }
})

test('“Tools” at the foot of a score’s Options opens them, and one press of Back is the score again, with Options closed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const score = page.url()
  const options = page.getByRole('dialog', { name: 'Options' })
  await button(page, 'Options').click()
  await chooseTool(page, 'Chords')
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  await options.waitFor({ state: 'hidden' })
  // The tools are open already, so their own Options has no way to them.
  await button(page, 'Options').click()
  await options.waitFor()
  assert.equal(await options.getByRole('button', { name: 'Tools' }).count(), 0)
  await page.keyboard.press('Escape')
  await page.goBack()
  await page.locator('.sheet').waitFor()
  assert.equal(page.url(), score)
  assert.equal(await options.isVisible(), false)
  assert.deepEqual(errors, [])
})

test('the arrow of the tools goes to the score under them after a reload, and to the library where nothing of the app is before them, and Back in the browser never returns to the tool', async () => {
  const { page, errors } = await openApp()
  const arrow = page.getByRole('link', { name: 'Back' })
  await openSample(page, 'Ode to Joy')
  const score = page.url()
  await goTo(page, '#/tools/tuner')
  await button(page, 'Start').waitFor()
  await page.reload()
  await arrow.click()
  await page.locator('.sheet').waitFor()
  assert.equal(page.url(), score)
  await page.goBack()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()

  // Another page of the same site is none of the app's.
  await page.goto(`${address}licences.txt`)
  await page.goto(`${address}#/tools/tuner`)
  await arrow.click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.goBack()
  assert.equal(page.url(), `${address}licences.txt`)
  assert.deepEqual(errors, [])
})

test('a score and a song stop playing as the tools are opened over them', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await button(page, 'Play').first().click()
  await button(page, 'Pause').first().waitFor()
  await goTo(page, '#/tools')
  await button(page, 'Start').waitFor()
  await page.goBack()
  await button(page, 'Play').first().waitFor()

  await page.goto(address)
  await paste(page)
  await button(page, 'Play').click()
  await button(page, 'Pause').waitFor()
  await goTo(page, '#/tools')
  await button(page, 'Start').waitFor()
  await page.goBack()
  await button(page, 'Play').waitFor()
  assert.deepEqual(errors, [])
})

test('a score that is played into hears nothing more once the tools are opened over it', async () => {
  const { page, errors } = await openApp(microphoneByTheSpeakers)
  await newRecorderScore(page, 'Take')
  await page.evaluate(() => window.standIn.allow())
  await startFromMicrophone(page)
  await page.getByText('Counting in').waitFor()
  assert.equal(await microphonesOpen(page), 1)
  await goTo(page, '#/tools')
  await button(page, 'Start').and(page.locator('.tool-go')).waitFor()
  assert.equal(await microphonesOpen(page), 0)
  assert.deepEqual(errors, [])
})

test('a tool is opened by its address, with its files fetched only then, and one press of Back leaves whichever is open', async () => {
  const { page, errors } = await openApp()
  await page.waitForLoadState('networkidle')
  const fetched: string[] = []
  page.on('request', (request) => fetched.push(request.url()))
  await goTo(page, '#/tools/metronome')
  await button(page, 'Tap').waitFor()
  assert.ok(fetched.some((url) => url.endsWith('.css')))

  await button(page, 'Tuner').click()
  await page.getByText('Press Start, then play a string.').waitFor()
  await page.goBack()
  await libraryListed(page)
  assert.equal(await button(page, 'Start').count(), 0)

  // The one that was used last opens again, and leads to the library where
  // nothing was open before it.
  await page.goto('about:blank')
  await page.goto(`${address}#/tools`)
  await page.getByText('Press Start, then play a string.').waitFor()
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.deepEqual(errors, [])
})

test('the tuner finds which string is played, and says to tighten it, to loosen it, or that it is in tune', async () => {
  const { page, errors } = await openTool('tuner')
  await startTuner(page)
  // The A string twenty cents flat, the D string in tune, and the low E a
  // semitone sharp.
  await play(page, 108.74, 1)
  await says(page, 'Tighten')
  await page.getByText('String 5 · 20 cents low', { exact: true }).waitFor()
  await page.locator('[data-played][aria-label="String 5, A"]').waitFor()
  // The face says one thing at a time: the note, one word, and the small
  // print. The word follows the note's letter, which a screen reader says.
  assert.deepEqual(await page.locator('.tuner-face > p').allTextContents(), [
    'A',
    'ATighten',
    'String 5 · 20 cents low',
  ])
  await play(page, 146.83, 1)
  await says(page, 'In tune')
  await page.locator('[data-played][aria-label="String 4, D"]').waitFor()
  await play(page, 87.31, 1)
  await says(page, 'Loosen')
  await page.getByText('String 6 · 100 cents high', { exact: true }).waitFor()
  await page.locator('[data-played][aria-label="String 6, E"]').waitFor()
  assert.deepEqual(errors, [])
})

test('Chords, among the tools, shows a typed chord on a guitar and a piano, as the fingering window’s look-up shows it', async () => {
  const { page, errors } = await openApp()
  await goTo(page, '#/tools/chords')
  await page.getByText('Type the name of a chord.').waitFor()
  assert.equal(await page.title(), 'Chords · Gakufu')
  const shapes = (lookUp: string) =>
    page
      .locator(lookUp)
      .getByRole('region', { name: 'Guitar' })
      .locator('.ways')
      .innerHTML()
  await page.getByLabel('Name of the chord').fill('Am7')
  const tool = page.getByRole('main')
  assert.equal(await tool.locator('.looked-up').textContent(), 'Am7')
  assert.deepEqual(await tool.locator('h4').allTextContents(), [
    'Guitar',
    'Piano',
  ])
  const inTools = await shapes('main')
  assert.match(inTools, /<svg/)

  await page.getByRole('link', { name: 'Back' }).click()
  await openSample(page, 'Study in A minor')
  await page.keyboard.press('p')
  await chooseInWindow(page, 'Look up a chord')
  await page.locator('#look-up').getByLabel('Name of the chord').fill('Am7')
  assert.equal(await shapes('#look-up'), inTools)
  assert.deepEqual(errors, [])
})

test('the tuning is chosen on the tuner, among groups that show each one’s notes, and its strings are then the ones tuned', async () => {
  const { page, errors } = await openTool('tuner')
  const tuning = page.getByLabel('Tuning')
  assert.deepEqual(
    await tuning
      .locator('optgroup')
      .evaluateAll((groups) =>
        groups.map((group) => [
          group.getAttribute('label'),
          ...[...group.children].map((option) => option.textContent),
        ]),
      ),
    [
      [
        'Standard',
        'Standard · E A D G B E',
        'Half a step down · E♭ A♭ D♭ G♭ B♭ E♭',
        'A whole step down · D G C F A D',
      ],
      [
        'Drop',
        'Drop D · D A D G B E',
        'Double drop D · D A D G B D',
        'Drop C♯ · C♯ G♯ C♯ F♯ A♯ D♯',
        'Drop C · C G C F A D',
        'Drop B · B F♯ B E G♯ C♯',
      ],
      [
        'Open',
        'Open D · D A D F♯ A D',
        'Open E · E B E G♯ B E',
        'Open G · D G D G B D',
        'Open A · E A E A C♯ E',
        'Open C · C G C G C E',
        'DADGAD · D A D G A D',
      ],
    ],
  )
  await tuning.selectOption({ label: 'Drop C · C G C F A D' })
  await startTuner(page)
  // The lowest string of drop C, in tune, which standard tuning would call
  // its low E four semitones flat.
  await play(page, 65.41, 1)
  await says(page, 'In tune')
  await page.locator('[data-played][aria-label="String 6, C"]').waitFor()
  await page.reload()
  assert.equal(
    await page.getByLabel('Tuning').locator('option:checked').textContent(),
    'Drop C · C G C F A D',
  )
  assert.deepEqual(errors, [])
})

test('a string that is pressed sounds its note, which is not taken for the string, and is the one that is tuned', async () => {
  const { page, errors } = await openTool('tuner')
  await startTuner(page)
  await button(page, 'String 5, A').click()
  await says(page, 'Listen.')
  assert.equal(await page.locator('.tuner-note').textContent(), 'A')
  await says(page, 'Play a string.')
  // The D string's pitch is far too high for the A string.
  await play(page, 146.83, 1)
  await says(page, 'Loosen')
  await button(page, 'String 5, A').click()
  await play(page, 146.83, 1)
  await says(page, 'In tune')
  assert.deepEqual(errors, [])
})

test('“Any note” names what is heard, by an A that can be changed', async () => {
  const { page, errors } = await openTool('tuner')
  await button(page, 'Any note').click()
  await button(page, 'Start').click()
  await page.evaluate(() => window.standIn.allow())
  await says(page, 'Play a note.')
  await play(page, 442, 1)
  await page.getByText('8 cents high', { exact: true }).waitFor()
  assert.equal(await page.locator('.tuner-note').textContent(), 'A4')

  await page.getByLabel('A in hertz').fill('442')
  await page.keyboard.press('Enter')
  await play(page, 442, 1)
  await says(page, 'In tune')
  await page.reload()
  assert.equal(await page.getByLabel('A in hertz').inputValue(), '442')
  assert.deepEqual(errors, [])
})

test('the microphone is let go when the tuner is stopped, left for another tool, closed, or hidden', async () => {
  const { page, errors } = await openTool('tuner')
  const ends = [
    () => button(page, 'Stop').click(),
    () => button(page, 'Metronome').click(),
    () => page.getByRole('link', { name: 'Back' }).click(),
    () =>
      page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden' })
        document.dispatchEvent(new Event('visibilitychange'))
      }),
  ]
  for (const end of ends) {
    await goTo(page, '#/tools/tuner')
    await startTuner(page)
    assert.equal(await microphonesOpen(page), 1)
    await end()
    await settled(page)
    assert.equal(await microphonesOpen(page), 0)
  }
  await page.getByText('Press Start, then play a string.').waitFor()
  assert.deepEqual(errors, [])
})

test('a microphone that is refused, missing, or taken is said, with what to do, and Start asks again', async () => {
  const { page, errors } = await openApp(() => {
    const refusals = ['NotAllowedError', 'NotFoundError', 'NotReadableError']
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('', refusals.shift())),
    })
  })
  await goTo(page, '#/tools/tuner')
  for (const said of [
    'The browser didn’t allow it. Allow it in its settings.',
    'No microphone was found.',
    'Microphone busy. Close what uses it, then try again.',
  ]) {
    await button(page, 'Start').click()
    await page.getByRole('alert').filter({ hasText: said }).waitFor()
  }
  assert.deepEqual(errors, [])
})

test('the metronome clicks at its tempo by the audio clock, follows it at once, and falls silent when it is left', async () => {
  const { page, errors } = await openTool('metronome')
  const clicks = () => page.evaluate(() => window.standIn.clicks)
  const clicked = (count: number) =>
    page.waitForFunction(
      (enough) => window.standIn.clicks.length >= enough,
      count,
    )
  await page.getByLabel('Beats a minute').fill('240')
  await page.keyboard.press('Enter')
  await button(page, 'One beat fewer').click()
  await page.keyboard.press('Space')
  await clicked(9)
  const [first, ...others] = (await clicks()).slice(0, 9)
  assert.ok(first)
  // Three beats to a measure, a quarter of a second apart, the first of each
  // higher than the others.
  for (const [index, { rate, time }] of others.entries()) {
    const beat = index + 1
    assert.ok(Math.abs(time - first.time - beat * 0.25) < 0.000_1)
    assert.equal(rate, beat % 3 === 0 ? 1 : 0.5)
  }
  await page.locator('.beat-blocks li[data-lit]').waitFor()

  await button(page, 'Eighths').click()
  const before = (await clicks()).length
  await clicked(before + 4)
  const [one, two] = (await clicks()).slice(-2)
  assert.ok(one && two)
  assert.ok(Math.abs(two.time - one.time - 0.125) < 0.000_1)

  await button(page, 'Tuner').click()
  const left = (await clicks()).length
  await page.waitForTimeout(400)
  assert.equal((await clicks()).length, left)
  assert.deepEqual(errors, [])
})

test('what is set for the metronome while its sound is still coming on holds from its first click', async () => {
  const { page, errors } = await openTool('metronome')
  await page.getByLabel('Beats a minute').fill('240')
  await page.keyboard.press('Enter')
  // Both presses are over before the sound can be on.
  await page.evaluate(() => {
    const press = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('.tools-screen button')]
        .find((one) => (one.ariaLabel ?? one.textContent) === name)
        ?.click()
    press('Start')
    press('One beat fewer')
  })
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  const clicks = await page.evaluate(() => window.standIn.clicks.slice(0, 5))
  assert.deepEqual(
    clicks.map(({ rate }) => rate),
    [1, 0.5, 0.5, 1, 0.5],
  )
  assert.deepEqual(errors, [])
})

test('a tempo is tapped with a key, and typed, slid, or stepped, within what a metronome has', async () => {
  const { page, errors } = await openTool('metronome')
  const tempo = page.getByLabel('Beats a minute')
  await page.clock.install()
  await stopClockIn(page, 1000)
  await page.keyboard.press('t')
  await page.clock.runFor(500)
  await page.keyboard.press('t')
  assert.equal(await tempo.inputValue(), '120')
  await button(page, 'Faster').click()
  assert.equal(await tempo.inputValue(), '121')
  await page.getByLabel('Tempo').press('ArrowLeft')
  assert.equal(await tempo.inputValue(), '120')
  await tempo.fill('9000')
  await tempo.press('Enter')
  assert.equal(await tempo.inputValue(), '300')
  await tempo.fill('fast')
  await tempo.press('Enter')
  assert.equal(await tempo.inputValue(), '300')
  assert.deepEqual(errors, [])
})

test('the block that is filled has the number of the beat that is heard', async () => {
  const { page, errors } = await openTool('metronome')
  await page.keyboard.press('Space')
  // The number that is filled a tenth of a second after a click has sounded.
  const filledAfter = async (click: number) => {
    const filled = await page.waitForFunction((index) => {
      const { audio, clicks } = window.standIn
      const sounded = clicks[index]?.time
      if (!audio || sounded === undefined) return false
      if (audio.currentTime < sounded + 0.1) return false
      return document.querySelector('.beat-blocks li[data-lit]')?.textContent
    }, click)
    return filled.jsonValue()
  }
  // Of four beats to a measure, the second click is the second beat, and the
  // fifth is the first beat of the next measure.
  assert.equal(await filledAfter(1), '2')
  assert.equal(await filledAfter(4), '1')
  assert.deepEqual(errors, [])
})

test('no block is more than a quarter of the screen, from one beat in a measure to twelve, on a phone, an iPad, and a computer', async () => {
  const { page, errors } = await openTool('metronome')
  const beats = page.getByLabel('Beats in a measure')
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const count of [1, 2, 4, 12]) {
      await beats.fill(String(count))
      await beats.press('Enter')
      await page
        .locator(`.beat-blocks li:nth-child(${count}):last-child`)
        .waitFor()
      const largest = await page
        .locator('.beat-blocks li')
        .evaluateAll((blocks) =>
          Math.max(
            ...blocks.map((block) => {
              const box = block.getBoundingClientRect()
              return box.width * box.height
            }),
          ),
        )
      assert.ok(
        largest <= (width * height) / 4,
        `${count} beats at ${width} by ${height}: ${largest}`,
      )
    }
  }
  assert.deepEqual(errors, [])
})

test('the metronome’s sound is chosen on it and kept, and Options over a tool is the app’s alone', async () => {
  const { page, errors } = await openTool('metronome')
  await button(page, 'Wood').click()
  await page.reload()
  await page.locator('[aria-pressed=true]').getByText('Wood').waitFor()
  for (const tool of ['Tuner', 'Metronome', 'Record']) {
    await button(page, tool).click()
    await button(page, 'Options').click()
    const options = page.locator('#options:popover-open')
    await options.waitFor()
    assert.equal(await options.getByRole('tab').count(), 0)
    await button(page, 'Close').click()
  }
  assert.deepEqual(errors, [])
})

test('all of a tool is in sight on the smallest phone and in a small window, in every look', async () => {
  const { page, errors } = await openApp()
  const cut: string[] = []
  for (const look of ['label', 'material', 'riso', 'sheer']) {
    await page.evaluate(
      (settings) => localStorage.setItem('gakufu.settings', settings),
      JSON.stringify({ look }),
    )
    await page.reload()
    await page.locator(`:root[data-look=${look}]`).waitFor()
    for (const [width, height] of [
      [320, 568],
      [320, 480],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const tool of ['tuner', 'metronome', 'record']) {
        await goTo(page, `#/tools/${tool}`)
        const main = page.locator(`main.${tool}`)
        await main.waitFor()
        const isWhole = await main.evaluate(
          (tool) =>
            tool.scrollHeight <= tool.clientHeight &&
            tool.scrollWidth <= tool.clientWidth,
        )
        if (!isWhole) cut.push(`${tool} in ${look} at ${width} by ${height}`)
      }
    }
  }
  assert.deepEqual(cut, [])
  assert.deepEqual(errors, [])
})
