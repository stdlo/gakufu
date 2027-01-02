// The bars around an open score, and what the library keeps: its trash, its
// samples, and its settings.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guitarStudy } from '@gakufu/core'
import { engine } from '@gakufu/test-browser'
import type { Download } from 'playwright'
import { makeList } from './begun.ts'
import { address, libraryListed, newContext } from './app.ts'
import { FOUR_ISSUES } from './fourIssues.ts'
import { laidOut } from './laidOut.ts'
import { keptOf, savedScore } from './savedScore.ts'
import { inTrash, openTrash, trashOf } from './trash.ts'
import {
  assertPageShown,
  chooseInRow,
  chooseInWindow,
  firstVoice,
  goOn,
  LENGTHS_PAGE,
  melodyIn,
  minuetPages,
  minuetScore,
  newRecorderScore,
  openApp,
  openFrom,
  openMore,
  openSample,
  openSelected,
  showAlso,
} from './editorPage.ts'
import {
  KEY_TAKEN,
  LEAST_NEEDED,
  SAMPLES,
  deleteScores,
  edgeShade,
  fitted,
  forget,
  leaveInFullStorage,
  storageThatFails,
  topWords,
} from './modesPage.ts'

test('Escape does one thing: it closes the chord look-up, or an open menu, and the mode stays', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', 'n']) await page.keyboard.press(key)
  const mode = page.locator('.status .mode')
  await chooseInWindow(page, 'Look up a chord')
  const lookUp = page.getByLabel('Name of the chord')
  await lookUp.fill('Am7')
  await lookUp.press('Escape')
  await lookUp.waitFor({ state: 'hidden' })
  assert.equal(await mode.textContent(), 'Notes')
  // The keys are the score's again.
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Edit')

  await page.keyboard.press('n')
  await openSelected(page)
  const menu = page.locator('#more-selected')
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await mode.textContent(), 'Notes')
  // Tab is the browser's, and nothing is said of it.
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Edit')
  assert.deepEqual(errors, [])
})

test('on a window 1200 wide the editing bar is whole in every mode, and Normal says how to enter the first of them', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1200, height: 800 })
  await openSample(page, 'Ode to Joy')
  const bar = page.locator('.bar.edit')
  const lengths = page.getByRole('button', {
    name: /^Length: /,
    disabled: false,
  })
  const shown: [string | null, number, number][] = []
  for (const key of ['e', 'n', '#', 'm', 'w', 'Escape', 'q']) {
    await page.keyboard.press(key)
    shown.push([
      await page.locator('.status .mode').textContent(),
      await bar.evaluate((el) => el.scrollWidth - el.clientWidth),
      await lengths.count(),
    ])
  }
  assert.deepEqual(shown, [
    ['Edit', 0, 0],
    ['Notes', 0, 5],
    ['Fingers', 0, 0],
    ['Measures', 0, 0],
    ['Words', 0, 0],
    ['Edit', 0, 0],
    ['Chords', 0, 0],
  ])
  await page.keyboard.press('Escape')
  await page.locator('.status .hint', { hasText: '? help' }).waitFor()
  assert.deepEqual(errors, [])
})

test('the status line says a few key hints of the mode whole, as many as there is room for, the first of them first, and last the key that opens Help', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'n']) await page.keyboard.press(key)
  const counts: number[] = []
  for (const width of [340, 540, 1440, 340]) {
    await page.setViewportSize({ width, height: 800 })
    await fitted(page)
    const { shown, isWhole } = await page
      .locator('.status')
      .evaluate((line) => ({
        shown: [...line.querySelectorAll('.hint')]
          .filter((hint) => hint.checkVisibility())
          .map((hint) => hint.textContent),
        isWhole: line.scrollWidth <= line.clientWidth,
      }))
    assert.equal(isWhole, true, `at ${width}`)
    counts.push(shown.length)
    const every = ['A to G a note', ' · O a chord', ' · 0 a rest', ' · ? help']
    // The widest has them all, and a narrower one as many from the first.
    assert.ok(shown.length > 0, `at ${width}`)
    assert.deepEqual(
      shown,
      every.slice(0, width < 1440 ? shown.length : 4),
      `at ${width}`,
    )
  }
  // The phone's line gives the hints a row to themselves, which the line of
  // a wider screen does not.
  const [narrowest, , , back] = counts
  assert.equal(back, narrowest)
  assert.deepEqual(errors, [])
})

test('the top bar is whole at every width with issues or none, and drops only the words there is no room for, the least needed first', async () => {
  const { page, errors } = await openApp()
  const bar = page.locator('.bar.top')
  for (const hasIssues of [false, true]) {
    if (hasIssues) {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await page.locator('input[type=file]').setInputFiles(FOUR_ISSUES)
      await bar.getByRole('button', { name: '4 issues' }).waitFor()
    } else await openSample(page, 'Ode to Joy')
    const counts: number[] = []
    for (const width of [801, 900, 1024, 1180, 1280, 1440]) {
      const all = LEAST_NEEDED.slice(hasIssues ? 0 : 1)
      await page.setViewportSize({ width, height: 800 })
      await fitted(page)
      const where = `${width} wide, ${hasIssues ? 'four issues' : 'no issues'}`
      const isWhole = await bar.evaluate(
        (row) => row.scrollWidth <= row.clientWidth,
      )
      assert.equal(isWhole, true, where)
      const words = await topWords(page)
      assert.deepEqual(
        words.toSorted(),
        all.slice(all.length - words.length).toSorted(),
        where,
      )
      counts.push(words.length)
      // The last word to go would not have fitted.
      const lastGone = all.at(-words.length - 1)
      if (words.length < all.length && lastGone) {
        const fits = await bar
          .locator('[data-short]', { hasText: lastGone.trim() })
          .evaluate((one) => {
            const row = one.closest('.bar')
            one.removeAttribute('data-short')
            const isWithin = row && row.scrollWidth <= row.clientWidth
            one.setAttribute('data-short', '')
            return isWithin
          })
        assert.equal(fits, false, where)
      }
      // Every control has its name, seen or not.
      for (const name of [...['Fingering', 'Piano', 'Find', 'Help', 'More']]) {
        await bar.getByRole('button', { name, exact: true }).waitFor()
      }
    }
    assert.deepEqual(
      counts,
      counts.toSorted((a, b) => a - b),
    )
    assert.equal(counts.at(-1), hasIssues ? 5 : 4)
  }
  assert.deepEqual(errors, [])
})

test('while a score is viewed with a mouse the editing tools are not drawn, Edit is one switch, and no note moves as it is pressed, on a computer and a tablet', async () => {
  const { page, errors } = await openApp()
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 820, height: 1180 },
  ]) {
    await page.setViewportSize(viewport)
    await openSample(page, 'Ode to Joy')
    const size = `${viewport.width} wide`
    const heads = () =>
      page.locator('.systems .vf-notehead').evaluateAll((all) =>
        all.map((head) => {
          const { x, y } = head.getBoundingClientRect()
          return [x, y]
        }),
      )
    const editing = page.getByRole('toolbar', { name: 'Editing' })
    const edit = page.getByRole('button', { name: 'Edit', exact: true })
    assert.equal(await editing.count(), 0, size)
    assert.equal(await page.locator('.bar.edit button').count(), 0, size)
    assert.equal(await edit.getAttribute('aria-pressed'), 'false', size)
    assert.equal(
      await page.getByRole('button', { name: 'View', exact: true }).count(),
      0,
      size,
    )
    const viewed = await heads()
    assert.notDeepEqual(viewed, [], size)

    await edit.click()
    await editing.getByRole('button', { name: 'Notes' }).waitFor()
    assert.equal(await edit.getAttribute('aria-pressed'), 'true', size)
    assert.deepEqual(await heads(), viewed, size)

    await edit.click()
    await editing.waitFor({ state: 'detached' })
    assert.equal(
      await page.locator('.status .mode').textContent(),
      'View',
      size,
    )
    assert.deepEqual(await heads(), viewed, size)
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.deepEqual(errors, [])
})

test('the top bar has its buttons in one place whatever the title, and one that opened something looks pressed', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  const places: number[][] = []
  for (const title of ['A', 'A title too long for the room that a title has']) {
    await newRecorderScore(page, title)
    places.push(
      await page
        .locator('.bar.top :is(button, input):visible')
        .evaluateAll((all) =>
          all.map((one) => one.getBoundingClientRect().left),
        ),
    )
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  assert.equal(places[0]?.length, 9)
  assert.deepEqual(places[0], places[1])

  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await openFrom(page, 'Find')
  await page.locator('.find-line').waitFor()
  // Pressed again, it closes what it opened.
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.locator('.find-line').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('on a computer Notes has no more than thirty buttons in sight, and what a next note is given less often is a page of ••• as six pictures, which it closes on', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Home', 'n']) await page.keyboard.press(key)
  const inSight = await page.locator('.bar :is(button, a):visible').count()
  assert.ok(inSight <= 30, String(inSight))
  await openSelected(page, LENGTHS_PAGE)
  const menu = page.locator('#more-selected')
  assert.deepEqual(
    await menu.locator('.tile > :last-child').allTextContents(),
    ['64th', '32nd', 'Triplet', 'Voice 1', 'Voice 2', 'Play in'],
  )
  await menu.getByRole('option', { name: '32nd' }).click()
  await menu.waitFor({ state: 'hidden' })
  await page.keyboard.press('g')
  const [first] = firstVoice(await savedScore(page, 'Ode to Joy'), 0) ?? []
  assert.equal(first?.duration.base, '32nd')
  assert.deepEqual(errors, [])
})

test('the sheet about a note dims what can do nothing now, which still says why when it is pressed', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Home']) await page.keyboard.press(key)
  const paste = page
    .locator('#more-selected')
    .getByRole('button', { name: 'Paste', exact: true })
  // Nothing is copied yet.
  await openSelected(page)
  assert.equal(await paste.getAttribute('aria-disabled'), 'true')
  await paste.click({ force: true })
  assert.equal(
    await page.locator('.status .notice').textContent(),
    'Nothing copied. Select notes, then “Copy”.',
  )
  await openSelected(page, 'Copy')
  await openSelected(page)
  assert.equal(await paste.getAttribute('aria-disabled'), null)
  // One note is selected, which is no chord.
  await goOn(page, LENGTHS_PAGE)
  assert.deepEqual(
    await page
      .locator('#more-selected .kind button[aria-disabled=true]')
      .allTextContents(),
    ['One note', 'Next inversion', 'Previous inversion'],
  )
  assert.deepEqual(errors, [])
})

test('Undo and the tabs keep their places in the editing bar in every mode, and on a small computer ••• is in sight in each', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1024, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const places = () =>
    page
      .locator('.bar.edit .group:not(.keys) button')
      .evaluateAll((tools) =>
        tools.map((tool) => tool.getBoundingClientRect().left),
      )
  const more = page.getByRole('button', { name: /^More for th/ })
  const inNormal = await places()
  assert.equal(inNormal.length, 7)
  for (const mode of ['Notes', 'Fingers', 'Words', 'Chords', /^Measure \d/]) {
    if (mode instanceof RegExp) await page.keyboard.press('Escape')
    await page.getByRole('button', { name: mode, exact: true }).click()
    assert.deepEqual(await places(), inNormal, `${mode}`)
    const box = await more.boundingBox()
    assert.ok(box && box.x + box.width <= 1024, `${mode}`)
  }
  assert.deepEqual(errors, [])
})

test('the row for a note, for its measure, and for both hands is the circle’s own choices, each pair with what makes less before what makes more', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  const row = () =>
    page.locator('.bar.edit .keys .tool > span:last-child').allTextContents()
  const taken = ['E', 'Measure 1', 'Both hands']
  assert.deepEqual(await row(), [
    ...taken,
    ...['Flat', 'Sharp', 'Lower', 'Higher', 'Shorter', 'Longer'],
    ...['Delete', 'More'],
  ])
  await page.getByRole('button', { name: 'Both hands' }).click()
  assert.deepEqual(await row(), [
    ...taken,
    ...['Paste', 'Copy', 'Lower', 'Higher', 'Add before', 'Add after'],
    ...['Delete', 'More'],
  ])
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  assert.equal((await savedScore(page, 'Ode to Joy')).measures.length, 15)
  // What is taken goes back to the note, which is the next measure's now.
  await page.getByRole('button', { name: 'G', exact: true }).click()
  await page.getByRole('button', { name: 'Higher', exact: true }).click()
  assert.equal(await page.locator('.status .mode').textContent(), 'Edit')
  assert.deepEqual(errors, [])
})

test('an edge with more tools past it is shaded in a light theme and a dark one, until the end is reached', async () => {
  const { page, errors } = await openApp()
  await page.setViewportSize({ width: 560, height: 800 })
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const bar = page.locator('.bar.edit')
    await bar.evaluate((el) => el.scrollTo(0, 0))
    assert.ok((await edgeShade(page)) > 60, colorScheme)
    await bar.evaluate((el) => el.scrollTo(el.scrollWidth, 0))
    assert.ok((await edgeShade(page)) < 5, colorScheme)
  }
  assert.deepEqual(errors, [])
})

test('space plays after a bar button was clicked, instead of pressing it again', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  assert.deepEqual(errors, [])
})

test('Enter says so where no issue is left, and in Notes the sheet about a note moves a clicked note an octave', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'Enter']) await page.keyboard.press(key)
  await page.getByText('No issues.').waitFor()
  await page.keyboard.press('n')
  await page.locator('.systems .vf-notehead').first().click({ force: true })
  await openSelected(page, 'An octave higher')
  assert.equal((await melodyIn(page, 0))[0], 'E5')
  assert.deepEqual(errors, [])
})

test('the status line says that the score is playing, and Escape stops it and goes no further', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'm', 'Space']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  const said = page.getByText('Playing. Space pauses, Esc stops.')
  await said.waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  assert.equal(await said.count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Measures')
  assert.deepEqual(errors, [])
})

test('an open score asks for no frames until it plays, and then follows the sound', async () => {
  // Counts the frames the page asks the browser for, but for those the
  // test itself waits for.
  const { page, errors } = await openApp(() => {
    const ask = window.requestAnimationFrame.bind(window)
    let asked = 0
    window.requestAnimationFrame = (callback) => {
      asked += 1
      return ask(callback)
    }
    window.framesAskedIn = async (frames) => {
      const before = asked
      for (let shown = 0; shown < frames; shown += 1) await new Promise(ask)
      return asked - before
    }
  })
  // How many frames the page asks for while the browser shows thirty.
  const framesAsked = () => page.evaluate(() => window.framesAskedIn?.(30))
  await openSample(page, 'Ode to Joy')
  // What opening the score asked for is over.
  await laidOut(page)
  assert.equal(await framesAsked(), 0)
  await page.keyboard.press('Space')
  await page.locator('.playhead').waitFor()
  assert.ok(((await framesAsked()) ?? 0) > 5)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  await page.locator('.playhead').waitFor({ state: 'hidden' })
  // The bar is fitted again in the frame after its Play button is back.
  await page.evaluate(() => window.framesAskedIn?.(2))
  assert.equal(await framesAsked(), 0)
  assert.deepEqual(errors, [])
})

test('Find while viewing finds an editing command and says what it needs', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find' }).fill('add a measure after')
  const option = page.getByRole('option', { name: /Add a measure after/ })
  assert.equal(await option.locator('small').textContent(), 'while editing')
  await page.keyboard.press('Enter')
  const notice = page.getByText('Viewing. E to edit.')
  await notice.waitFor()
  await page.keyboard.press('Escape')
  await notice.waitFor({ state: 'detached' })
  const score = await savedScore(page, 'Ode to Joy')
  assert.equal(score.measures.length, 16)
  assert.deepEqual(errors, [])
})

test('− and + beside the key move the whole score while it is viewed and turns editing on, and Undo puts the key back', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const mode = page.locator('.status .mode')
  assert.equal(await mode.textContent(), 'View')
  await openMore(page)
  const transpose = page.getByRole('group', { name: 'Transpose' })
  await transpose.getByText('C major').waitFor()
  for (const key of ['D♭ major', 'D major']) {
    await transpose.getByRole('button', { name: 'Up a semitone' }).click()
    await transpose.getByText(key).waitFor()
  }
  await page.keyboard.press('Escape')
  assert.equal(await mode.textContent(), 'Edit')
  const transposed = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(transposed.measures[0]?.key, { fifths: 2, mode: 'major' })
  const undo = page
    .locator('.bar.edit')
    .getByRole('button', { name: 'Undo', exact: true })
  for (let press = 0; press < 2; press += 1) await undo.click()
  assert.equal(await mode.textContent(), 'Edit')
  const undone = await savedScore(page, 'Ode to Joy')
  assert.deepEqual(undone.measures[0]?.key, { fifths: 0, mode: 'major' })
  assert.deepEqual(errors, [])
})

test('stored settings that are not choices fall back to the defaults, and one that is a choice is kept', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() =>
    localStorage.setItem(
      'gakufu.settings',
      JSON.stringify({ accent: 'chartreuse', theme: 7, paper: 'cream' }),
    ),
  )
  await page.reload()
  await libraryListed(page)
  assert.deepEqual(
    await page.evaluate(() => ({ ...document.documentElement.dataset })),
    {
      look: 'label',
      accent: 'vermilion',
      paper: 'cream',
      pointer: 'mouse',
      keys: '',
    },
  )
  assert.deepEqual(errors, [])
})

test("a score's sheet in the library changes its instrument, and takes the change back", async () => {
  const { page, errors } = await openApp()
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  await chooseInRow(page, 'Study in A minor', 'Turn into…', 'A piano score')
  await study.getByText('piano · 8 measures').waitFor()
  const changed = await savedScore(page, 'Study in A minor')
  assert.equal(changed.parts[0]?.staves.length, 1)

  // The change is taken back from the row, strings and frets and all.
  await study.getByRole('status').getByText('Now a piano score.').waitFor()
  await study.getByRole('button', { name: 'Undo' }).click()
  await study.getByText('guitar · 8 measures').waitFor()
  const undone = await savedScore(page, 'Study in A minor')
  assert.deepEqual(undone.parts[0], guitarStudy().parts[0])

  // Escape closes the sheet and gives the keyboard back to its button.
  const more = page.getByRole('button', { name: 'More for Ode to Joy' })
  await more.click()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.more:popover-open').count(), 0)
  assert.equal(
    await more.evaluate((button) => button === document.activeElement),
    true,
  )

  assert.deepEqual(errors, [])
})

test('the Undo of an instrument’s change goes as the score is added to a list, whose word it would stand beside', async () => {
  const { page, errors } = await openApp()
  const choose = (...names: string[]) =>
    chooseInRow(page, 'Jingle Bells', ...names)
  await choose('Add to a list…', 'New list…')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await choose('Turn into…', 'A guitar score')
  const row = page.getByRole('listitem').filter({ hasText: 'Jingle Bells' })
  const undo = row.getByRole('button', { name: 'Undo' })
  await undo.waitFor()
  await choose('Add to a list…', 'New list$')
  await row.getByRole('status').getByText('In “New list”.').waitFor()
  assert.equal(await undo.count(), 0)
  assert.deepEqual(errors, [])
})

test('a score deleted from its menu can be put back where it was, a double click on Delete included', async () => {
  const { page, errors } = await openApp()
  // Enough rows for the menu to lie over others, which a second click falls on.
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) {
    await newRecorderScore(page, title)
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }
  const rows = page.locator('.column > .rows > li')
  await page.getByRole('link', { name: /^Five/ }).waitFor()
  const before = await savedScore(page, 'Five')
  await page.getByRole('button', { name: 'More for Five' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).dblclick()
  await rows.first().getByText('Deleted “Five”.').waitFor()
  await assert.rejects(savedScore(page, 'Five'))
  assert.equal(await rows.count(), 8)
  await rows.first().getByRole('button', { name: 'Undo' }).click()
  await rows.first().getByRole('link', { name: /^Five/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Five'), before)
  assert.deepEqual(errors, [])
})

test('the original pages open with a score while it has issues, and stay hidden once hidden or once there are none', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const pages = page.getByRole('complementary', { name: 'Original pages' })
  const toggle = async () => {
    await page.keyboard.press('Control+k')
    await page.keyboard.type('original pages show')
    await page.keyboard.press('Enter')
  }
  const reopen = async () => {
    await page.reload()
    await page.locator('.systems svg').first().waitFor()
  }
  await reopen()
  assert.equal(await pages.count(), 1)

  await toggle()
  await pages.waitFor({ state: 'detached' })
  await reopen()
  assert.equal(await pages.count(), 0)
  await toggle()
  await pages.waitFor()
  await reopen()
  assert.equal(await pages.count(), 1)

  // Each issue is passed as right, until none is left.
  const left = page.getByRole('button', { name: /issues?$/ })
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  while ((await left.count()) > 0) {
    const before = await left.innerText()
    await page.keyboard.press('Enter')
    await page.waitForFunction(
      (words) =>
        ![...document.querySelectorAll('button')].some(
          (button) => button.innerText === words,
        ),
      before,
    )
  }
  await savedScore(page, 'Minuet in A minor')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Minuet/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await pages.count(), 0)
  await reopen()
  assert.equal(await pages.count(), 0)
  assert.deepEqual(errors, [])
})

test('a deleted score can be put back after a reload for 14 days, and is then gone with its pages', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  const address = page.url()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const remove = async () => {
    await chooseInRow(page, title, 'Delete')
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  const listed = page.getByRole('link', { name: new RegExp(`^${title}`) })
  const trash = trashOf(page)

  await remove()
  await page.reload()
  await openTrash(page)
  await inTrash(page, title)
    .getByText(/ · goes in 14 days$/)
    .waitFor()
  assert.equal(await listed.count(), 0)
  await page.getByRole('searchbox').fill(title)
  await page.getByText('Nothing matches.').waitFor()
  // Its address opens nothing, and leads back here.
  await page.goto(address)
  await openTrash(page)
  await inTrash(page, title).getByRole('button', { name: 'Put back' }).click()
  await listed.click()
  await assertPageShown(page)

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await remove()
  const visitAfter = async (hours: number) => {
    await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
    await page.reload()
    await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  }
  await visitAfter(14 * 24 - 1)
  await trash.waitFor()
  await visitAfter(14 * 24 + 1)
  assert.equal(await trash.count(), 0)
  assert.deepEqual(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('gakufu')
          request.onsuccess = () => {
            const kept = request.result
              .transaction('sources')
              .objectStore('sources')
              .getAllKeys()
            kept.onsuccess = () => resolve(kept.result)
          }
        }),
    ),
    [],
  )
  assert.deepEqual(errors, [])
})

test('a score is deleted for good once that is confirmed in its row, a double click on it does nothing more than ask, and nothing of the score is left in the browser', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  const id = decodeURIComponent(page.url().split('/').at(-1) ?? '')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('original pages show')
  await page.keyboard.press('Enter')
  await page
    .getByRole('complementary', { name: 'Original pages' })
    .waitFor({ state: 'detached' })
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await makeList(page, 'Evening', title, 'Ode to Joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByText(`Deleted “${title}”.`).waitFor()
  await page.reload()

  const trash = await openTrash(page)
  const forGood = trash.getByRole('button', { name: 'Delete for good' })
  const sure = trash.getByRole('button', { name: 'Yes, delete' })
  await forGood.dblclick()
  await sure.waitFor()
  await forGood.click()
  await sure.waitFor({ state: 'detached' })
  await leaveInFullStorage(page, id)
  assert.deepEqual(await keptOf(page, id), [
    'besides',
    `gakufu.leaving.${id}`,
    'gakufu.opened',
    'gakufu.pagesHidden',
    'gakufu.places',
    'listed',
    'lists',
    'reports',
    'scores',
    'sources',
  ])

  await forGood.click()
  await sure.click()
  await trash.waitFor({ state: 'detached' })
  assert.deepEqual(await keptOf(page, id), [])
  await page.reload()
  await page
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score')
    .waitFor()
  assert.equal(await page.getByText(title).count(), 0)
  assert.deepEqual(errors, [])
})

test('one deleted score at a time asks whether it is to go for good, and no second press in one place meets an answer, however wide the window', async () => {
  for (const width of [1280, 390]) {
    const { page, errors } = await openApp()
    await page.setViewportSize({ width, height: 900 })
    await deleteScores(page, SAMPLES)
    await page.reload()
    await openTrash(page)
    const rows = inTrash(page)
    // The first is the whole trash's.
    const ask = page.locator('.asks button[aria-expanded]')
    const answers = page.getByRole('button', { name: /^Yes, / })

    // Each row asked after one over it, then after one under it. The button
    // stays under the finger, and what the second press meets is that button.
    for (const [first, second] of [
      [0, 1],
      [1, 0],
      [2, 3],
    ] as const) {
      await ask.nth(first).click()
      await answers.waitFor()
      const { x, y } = (await ask.nth(second).boundingBox()) ?? { x: 0, y: 0 }
      await page.mouse.click(x + 20, y + 10)
      assert.equal(await answers.count(), 1)
      assert.equal(await ask.nth(second).getAttribute('aria-expanded'), 'true')
      await page.mouse.click(x + 20, y + 10)
      await answers.waitFor({ state: 'detached' })
      assert.equal(await rows.count(), 3)
    }

    // A press elsewhere, which may move the rows, takes the question away.
    await ask.first().click()
    await answers.waitFor()
    await page.locator('footer').click({ position: { x: 2, y: 2 } })
    await answers.waitFor({ state: 'detached' })

    // The rows move up under a second press on the answer itself.
    await ask.nth(2).click()
    await ask.nth(1).click()
    const { x, y } = (await answers.boundingBox()) ?? { x: 0, y: 0 }
    await page.mouse.click(x + 20, y + 10)
    await page.waitForFunction(
      () => document.querySelectorAll('.in-trash > li').length === 2,
    )
    // Whatever is there then, neither a second press nor a third deletes it.
    await page.mouse.click(x + 20, y + 10)
    await page.mouse.click(x + 20, y + 10)
    assert.equal(await rows.count(), 2)
    assert.deepEqual(errors, [])
  }
})

test('after “Yes, delete” by keyboard the next deleted score’s button has the focus, then the one’s before, and the list where none is left', async () => {
  const { page, errors } = await openApp()
  await deleteScores(page, SAMPLES)
  await page.reload()
  await openTrash(page)
  // What went last is first.
  const [first = '', second = '', third = ''] = SAMPLES.toReversed()
  const forGood = async (title: string) => {
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await inTrash(page, title).waitFor({ state: 'detached' })
  }
  const buttonOf = (title: string) =>
    inTrash(page, title).getByRole('button', { name: 'Delete for good' })
  const isFocused = (title: string) =>
    buttonOf(title).evaluate((button) => button === document.activeElement)

  await buttonOf(second).focus()
  await forGood(second)
  assert.equal(await isFocused(third), true)
  await forGood(third)
  assert.equal(await isFocused(first), true)
  await forGood(first)
  assert.equal(
    await page
      .locator('.column > .rows')
      .evaluate((list) => list === document.activeElement),
    true,
  )
  assert.deepEqual(errors, [])
})

test('the trash is emptied at once, but for a score that another tab has put back', async () => {
  const { page, errors } = await openApp()
  await deleteScores(page, SAMPLES)
  await page.reload()
  const trash = await openTrash(page)
  await trash.getByText('3 things').waitFor()

  const other = await page.context().newPage()
  await other.goto(page.url())
  await openTrash(other)
  await inTrash(other, 'Ode to Joy')
    .getByRole('button', { name: 'Put back' })
    .click()
  await other.getByRole('link', { name: /^Ode to Joy/ }).waitFor()

  await trash.getByRole('button', { name: 'Empty trash' }).click()
  await trash.getByText('3 things will be gone.').waitFor()
  await trash.getByRole('button', { name: 'Yes, empty' }).click()
  await page.getByText('“Ode to Joy” was put back meanwhile.').waitFor()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.equal(await trash.count(), 0)
  assert.deepEqual(errors, [])
})

test('what another tab saves of a deleted score is kept, whether or not it is put back', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Shared')
  const other = await page.context().newPage()
  await other.goto(new URL('./', page.url()).href)
  await chooseInRow(other, 'Shared', 'Delete')
  await other.getByText('Deleted “Shared”.').waitFor()
  await page.keyboard.press('g')
  const saved = await savedScore(page, 'Shared')
  assert.equal(firstVoice(saved, 0)?.[0]?.notes[0]?.step, 'G')
  await other.getByRole('button', { name: 'Undo' }).click()
  await other.getByRole('link', { name: /^Shared/ }).waitFor()
  assert.deepEqual(await savedScore(page, 'Shared'), saved)
  assert.deepEqual(errors, [])
})

test('“New” has each sample score the library lacks, and leaves the scores that are there as they are', async () => {
  const { page, errors } = await openApp()
  const samples = page
    .getByRole('dialog', { name: 'New' })
    .getByRole('group', { name: 'Sample scores' })
  const rows = page.locator('.library li')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Piano', exact: true }).waitFor()
  assert.equal(await samples.count(), 0)
  await page.keyboard.press('Escape')

  // A library from before the recorder's sample, whose user has changed
  // the piano's.
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'ArrowUp']) await page.keyboard.press(key)
  const changed = await savedScore(page, 'Ode to Joy')
  await forget(page, 'sample-jingle-bells')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.equal(await rows.count(), 2)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  assert.deepEqual(await samples.getByRole('button').allTextContents(), [
    'Jingle Bells',
  ])
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  assert.equal((await savedScore(page, 'Jingle Bells')).measures.length, 16)
  assert.deepEqual(await savedScore(page, 'Ode to Joy'), changed)

  // One that was deleted is put back.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Jingle Bells' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByText('Deleted “Jingle Bells”.').waitFor()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await samples.getByRole('button', { name: 'Jingle Bells' }).click()
  await page.getByRole('heading', { name: 'Jingle Bells' }).first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Jingle Bells/ }).waitFor()
  assert.equal(await rows.count(), 3)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Piano', exact: true }).waitFor()
  assert.equal(await samples.count(), 0)
  assert.deepEqual(errors, [])
})

test('a library that was emptied stays empty, and says how to start', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('searchbox').fill('no such score')
  await page.getByText('Nothing matches.').waitFor()
  await page.getByRole('searchbox').fill('')
  for (const title of ['Study in A minor', 'Jingle Bells', 'Ode to Joy']) {
    await chooseInRow(page, title, 'Delete')
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
  await page.reload()
  await page.getByText('Nothing here yet.').waitFor()
  assert.equal(await page.locator('.column > .rows > li').count(), 0)
  assert.deepEqual(errors, [])
})

test('a library the browser refuses to store says the browser’s reason', async () => {
  // Stands in for a browser that refuses a score after taking it, as one
  // with no room left does: the refusal comes later, on the request.
  const { page, errors } = await openApp(() => {
    IDBObjectStore.prototype.put = function refused(value: unknown) {
      this.add(value)
      return this.add(value)
    }
  })
  assert.equal(
    await page.getByText(/^The library could not be opened\./).textContent(),
    `The library could not be opened. ${KEY_TAKEN[engine]}`,
  )
  assert.deepEqual(errors, [])
})

test('the browser is asked to keep the library once it has a score of its own, and the warning until then has the way to syncing', async () => {
  const context = await newContext()
  // Stands in for a browser that agrees, and counts how often it is asked.
  await context.addInitScript(() => {
    StorageManager.prototype.persist = async () => {
      const asked = Number(localStorage.getItem('asked') ?? 0) + 1
      localStorage.setItem('asked', String(asked))
      return true
    }
    StorageManager.prototype.persisted = async () =>
      localStorage.getItem('asked') !== null
  })
  const page = await context.newPage()
  const asked = () => page.evaluate(() => localStorage.getItem('asked'))
  await page.goto(address)
  const warning = page.getByText(/^Only in this browser/)
  await warning.waitFor()
  assert.equal(await asked(), null)
  await warning.getByRole('button', { name: 'Sync' }).click()
  await page.getByRole('dialog', { name: 'Syncing' }).waitFor()
  await page.keyboard.press('Escape')

  await newRecorderScore(page, 'Mine')
  await page.keyboard.press('g')
  await savedScore(page, 'Mine')
  assert.equal(await asked(), '1')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Mine/ }).waitFor()
  await warning.waitFor({ state: 'detached' })
})

test("a score's sheet is for the score as another tab left it", async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await chooseInRow(other, 'Study in A minor', 'Turn into…', 'A piano score')
  await other.getByText('piano · 8 measures').waitFor()

  await page.getByText('guitar · 8 measures').waitFor()
  await chooseInRow(page, 'Study in A minor', 'Turn into…')
  await page.getByRole('button', { name: 'A guitar score' }).waitFor()
  await page.getByText('piano · 8 measures').waitFor()
  assert.deepEqual(errors, [])
})

test('a copy from a sheet whose score could not be read says so, and hands over no older copy', async () => {
  const { page, errors } = await openApp(storageThatFails)
  const row = page.getByRole('listitem').filter({ hasText: 'Study in A minor' })
  await chooseInRow(page, 'Study in A minor', 'Turn into…', 'A piano score')
  await page.getByText('piano · 8 measures').waitFor()
  await page.evaluate(() => {
    const { failReads } = window as { failReads?: () => void }
    failReads?.()
  })
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))
  await chooseInRow(page, 'Study in A minor', 'Save a copy as…', 'MusicXML')
  assert.equal(
    await row.getByRole('alert').innerText(),
    'It couldn’t be read from storage. Reload the page.',
  )
  assert.equal(downloads.length, 0)
  assert.deepEqual(errors, [])
})

test('a score another tab deleted goes to the trash when its sheet is opened', async () => {
  const { page, errors } = await openApp()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await chooseInRow(other, 'Ode to Joy', 'Delete')
  await other.getByText('Deleted “Ode to Joy”.').waitFor()

  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor({
    state: 'detached',
  })
  await openTrash(page)
  await inTrash(page, 'Ode to Joy').waitFor()
  assert.equal(await page.getByRole('link', { name: /Study/ }).count(), 1)
  assert.deepEqual(errors, [])
})

test('scores stored before the library kept a list of them are listed, and the deleted one in the trash', async () => {
  const context = await newContext()
  const page = await context.newPage()
  // A page at the app's address that does not start the app.
  await page.goto(new URL('icon.svg', address).href)
  await page.evaluate(
    (score) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu', 2)
        request.onupgradeneeded = () => {
          for (const name of ['scores', 'sources', 'checked']) {
            request.result.createObjectStore(name, { keyPath: 'id' })
          }
        }
        request.onsuccess = () => {
          const database = request.result
          const writing = database.transaction('scores', 'readwrite')
          const { id, title } = score
          const scores = writing.objectStore('scores')
          scores.put({ id, title, updated: 0, score })
          scores.put({
            id: 'gone',
            title: 'Gone',
            updated: 0,
            score: { ...score, id: 'gone', title: 'Gone' },
            deleted: Date.now(),
          })
          writing.oncomplete = () => {
            database.close()
            resolve()
          }
          writing.onerror = () => reject(writing.error)
        }
        request.onerror = () => reject(request.error)
      }),
    guitarStudy(),
  )
  await page.goto(address)
  const study = page
    .getByRole('listitem')
    .filter({ hasText: 'Study in A minor' })
  await study.getByText('guitar · 8 measures').waitFor()
  // The library was not empty, so it was given no samples, and the score
  // that was deleted then is in the trash, to be put back.
  assert.equal(await page.getByRole('link', { name: /measures/ }).count(), 1)
  await openTrash(page)
  await inTrash(page, 'Gone').getByRole('button', { name: 'Put back' }).click()
  await page.getByRole('link', { name: /^Gone/ }).waitFor()
  await study.getByRole('link').click()
  await page.locator('.systems .vf-notehead').first().waitFor()
})

test('a whole measure selected with M is fingered note by note for guitar and recorder', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('p')
  await showAlso(page, 'guitar', 'piano', 'recorder')
  await page.keyboard.press('m')
  await page
    .getByRole('region', { name: 'Guitar' })
    .getByRole('button', { name: 'Tablature' })
    .click()
  await page
    .getByRole('img', {
      name: 'Tablature: string 1 fret 0, string 1 fret 0, string 1 fret 1, string 1 fret 3',
    })
    .waitFor()
  const recorder = page.getByRole('region', { name: 'Recorder' })
  await recorder.getByText('G5', { exact: true }).waitFor()
  const played = recorder.locator('.drawing strong')
  assert.deepEqual(await played.allTextContents(), ['E5', 'E5', 'F5', 'G5'])
  assert.equal(await recorder.getByText('too low').count(), 0)
  assert.deepEqual(errors, [])
})

test('M twice selects the measure on both staves, the fingering panel then shows both hands, and {, Shift+Home, and Shift+End select on to other measures', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  for (const key of ['e', 'p', ']', 'm']) await page.keyboard.press(key)
  const status = page.locator('.status')
  assert.equal(await status.locator('.mode').textContent(), 'Measures')
  assert.equal(
    await status.locator('.mode-detail').textContent(),
    '2 of 16 · changes go to the whole measure',
  )
  const handsAre = (...names: string[]) =>
    page.waitForFunction(
      (expected) =>
        [...document.querySelectorAll('.hand h2')]
          .map((heading) => heading.textContent)
          .join() === expected,
      names.join(),
    )
  await handsAre('Right hand')
  assert.equal(await page.locator('.overlay .measure').count(), 1)

  await page.keyboard.press('m')
  assert.equal(
    await status.locator('.mode-detail').textContent(),
    '2 of 16 · both hands · changes go to the whole measure',
  )
  await handsAre('Left hand', 'Right hand')
  // The left hand's B, D, and G.
  assert.equal(
    await page
      .getByRole('region', { name: 'Left hand' })
      .locator('.mark.now')
      .count(),
    3,
  )
  assert.equal(await page.locator('.overlay .measure').count(), 2)
  // No note is marked by itself: the measures are the selection.
  assert.equal(await page.locator('.overlay .selected').count(), 0)

  await page.keyboard.press('m')
  await handsAre('Right hand')

  for (const [key, detail] of [
    ['Shift+End', 'measures 2 to 16 of 16'],
    ['{', 'measures 2 to 15 of 16'],
    ['Shift+Home', 'measures 1 to 2 of 16'],
  ] as const) {
    await page.keyboard.press(key)
    assert.equal(await status.locator('.mode-detail').textContent(), detail)
  }
  assert.deepEqual(errors, [])
})

test('a double click on a note selects its whole measure', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const note = page.locator('.systems .vf-notehead').nth(2)
  await page.keyboard.press('p')
  // The selection's overlay lies over the notes, so the click is made at
  // the note's place whatever is on top.
  await note.dblclick({ force: true })
  await page
    .getByRole('region', { name: 'Right hand' })
    .getByText('E E F G', { exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})
