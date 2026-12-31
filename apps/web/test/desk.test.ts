import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange, type Asked } from '../src/desk.ts'

const ALONE: Asked = {
  width: 1440,
  height: 900,
  pages: false,
  issues: false,
  comparing: false,
  fingering: undefined,
  fingeringWidth: 360,
  piano: false,
}

// The rows of the grid that a template names, each as its areas.
function rowsOf(template: string): string[][] {
  return [...template.matchAll(/'([^']+)'/g)].map(([, row = '']) =>
    row.split(' '),
  )
}

test('all that is asked for has a place of its own beside the score, on every screen', () => {
  const sizes = [
    [390, 844],
    [844, 390],
    [820, 1180],
    [1180, 820],
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
  ] as const
  const yesOrNo = [true, false]
  const sides = ['left', 'right', 'bottom', undefined] as const
  const docked = sides.flatMap((side) =>
    yesOrNo.map((piano) => [side, piano] as const),
  )
  for (const [width, height] of sizes) {
    for (const [fingering, piano] of docked) {
      for (const pages of yesOrNo) {
        for (const issues of yesOrNo) {
          const windows = { fingering, piano }
          const asked = { ...ALONE, width, height, pages, issues, ...windows }
          const { template, at, takesTurns } = arrange(asked)
          const rows = rowsOf(template)
          const shown = [
            'score',
            ...(pages && !takesTurns ? ['pages'] : []),
            ...(issues ? ['issues'] : []),
            ...(fingering ? ['fingering'] : []),
            ...(piano ? ['piano'] : []),
          ]
          const about = `${template} for ${JSON.stringify(asked)}`
          assert.deepEqual(
            [...new Set(rows.flat())].toSorted(),
            shown.toSorted(),
            about,
          )
          // A name in cells that make no rectangle has the grid refused.
          for (const name of shown) {
            const has = rows.filter((row) => row.includes(name))
            const cells = rows.flat().filter((cell) => cell === name).length
            const across = has[0]?.filter((cell) => cell === name).length ?? 0
            assert.equal(cells, across * has.length, about)
          }
          assert.equal(at.fingering === undefined, fingering === undefined)
        }
      }
    }
  }
})

test('the fingering is docked at the side it was given, as wide as it was made, and at the bottom it is as wide as the screen', () => {
  assert.equal(
    arrange({ ...ALONE, fingering: 'right', fingeringWidth: 420 }).template,
    "'score fingering' minmax(0, 1fr) / minmax(0, 1fr) 420px",
  )
  assert.equal(
    arrange({ ...ALONE, fingering: 'left' }).template,
    "'fingering score' minmax(0, 1fr) / 360px minmax(0, 1fr)",
  )
  assert.equal(
    arrange({ ...ALONE, fingering: 'bottom', issues: true }).template,
    "'score issues' minmax(0, 1fr) 'fingering fingering' fit-content(60%) / minmax(0, 1fr) 360px",
  )
})

test('the piano is the last thing at the bottom, and with the fingering there each has less of the height', () => {
  assert.equal(
    arrange({ ...ALONE, fingering: 'right', piano: true }).template,
    "'score fingering' minmax(0, 1fr) 'piano piano' fit-content(60%) / minmax(0, 1fr) 360px",
  )
  const both = arrange({ ...ALONE, fingering: 'bottom', piano: true })
  assert.equal(
    both.template,
    "'score' minmax(0, 1fr) 'fingering' fit-content(40%) 'piano' fit-content(40%) / minmax(0, 1fr)",
  )
  assert.equal(both.most.height, 297)
  const phone = { ...ALONE, width: 390, height: 844 }
  assert.deepEqual(arrange({ ...phone, piano: true }).at, { piano: 'bottom' })
})

test('two that are at the same side share its column, the fingering under the other', () => {
  const { template, under } = arrange({
    ...ALONE,
    fingering: 'right',
    issues: true,
  })
  assert.equal(
    template,
    "'score issues' minmax(0, 1fr) 'score fingering' fit-content(60%) / minmax(0, 1fr) 360px",
  )
  assert.deepEqual(under, ['fingering'])
})

test('the original pages give way to a fingering window at the right, down to where they are too narrow to read', () => {
  const both: Asked = { ...ALONE, pages: true, fingering: 'right' }
  assert.deepEqual(arrange({ ...both, width: 1280 }).widths, {
    left: 320,
    right: 360,
  })
  const narrow = arrange({ ...both, width: 1180 })
  assert.deepEqual(narrow.at, { pages: 'left', fingering: 'left' })
  assert.deepEqual(narrow.under, ['fingering'])
})

test('pages that are compared are over all else, so that a measure is over the same in the score, and beside it on a phone on its side', () => {
  const comparing: Asked = { ...ALONE, pages: true, comparing: true }
  const beside = arrange({ ...comparing, issues: true, fingering: 'left' })
  assert.equal(
    beside.template,
    "'pages pages pages' 44% 'fingering score issues' minmax(0, 1fr) / 360px minmax(0, 1fr) 360px",
  )
  assert.equal(beside.at.pages, 'top')
  const phone = { ...comparing, width: 390, height: 844, piano: true }
  assert.equal(
    arrange(phone).template,
    "'pages' 44% 'score' minmax(0, 1fr) 'piano' auto / minmax(0, 1fr)",
  )
  assert.equal(
    arrange({ ...comparing, width: 667, height: 375 }).template,
    "'pages score' minmax(0, 1fr) / 44% minmax(0, 1fr)",
  )
})

test('a phone has the fingering at the bottom wherever it was given a place, and shows the pages and the score by turns beside the list', () => {
  const phone: Asked = { ...ALONE, width: 390, height: 844 }
  assert.deepEqual(arrange({ ...phone, fingering: 'left' }).at, {
    fingering: 'bottom',
  })
  const checking = arrange({ ...phone, pages: true, issues: true })
  assert.equal(checking.takesTurns, true)
  assert.equal(
    checking.template,
    "'score' minmax(0, 1fr) 'issues' 42% / minmax(0, 1fr)",
  )
})

test('the fingering is made no wider by hand than leaves it at the side it was given, and has no width of its own under the original pages', () => {
  const both: Asked = { ...ALONE, pages: true, fingering: 'right' }
  const { most } = arrange({ ...both, width: 1280 })
  assert.equal(most.width, 400)
  const widest = arrange({ ...both, width: 1280, fingeringWidth: 400 })
  assert.equal(widest.at.fingering, 'right')
  const wider = arrange({ ...both, width: 1280, fingeringWidth: 401 })
  assert.equal(wider.at.fingering, 'left')
  assert.equal(wider.most.width, undefined)
  assert.equal(arrange({ ...ALONE, fingering: 'left' }).most.width, 720)
  assert.equal(arrange({ ...ALONE, fingering: 'bottom' }).most.width, undefined)
})
