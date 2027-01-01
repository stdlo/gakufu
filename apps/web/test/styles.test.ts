// What every stylesheet of the app keeps to, as docs/interface.md says.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SOURCE = fileURLToPath(new URL('../src/', import.meta.url))

type Declaration = { property: string; value: string }

function declarationsIn(css: string): Declaration[] {
  const plain = css.replaceAll(/\/\*[^]*?\*\//g, '')
  return [...plain.matchAll(/(?<=[{;]\s*)([\w-]+):\s*([^;{}]+);/g)].map(
    ([, property = '', value = '']) => ({
      property,
      value: value.replaceAll(/\s+/g, ' '),
    }),
  )
}

// The declarations of every stylesheet that break a rule.
async function strays(
  isStray: (declaration: Declaration) => boolean,
): Promise<string[]> {
  const found: string[] = []
  for await (const name of glob('**/*.css', { cwd: SOURCE })) {
    const css = await readFile(SOURCE + name, 'utf8')
    for (const declaration of declarationsIn(css).filter(isStray)) {
      found.push(`${name}: ${declaration.property}: ${declaration.value}`)
    }
  }
  return found.toSorted()
}

// A gap, a padding, or a margin that is not made of steps of the scale alone,
// or of what covers the edge of the screen, or of the larger of the two.
function isOffScale({ property, value }: Declaration): boolean {
  const steps = value.replaceAll(
    /max\((var\(--space-\d+\)), var\(--inset-\w+\)\)/g,
    '$1',
  )
  return (
    /^((row-|column-)?gap|(padding|margin)(-.*)?)$/.test(property) &&
    steps
      .split(' ')
      .some((part) => !/^(0|auto|var\(--(space-\d+|inset-\w+)\))$/.test(part))
  )
}

// A colour written out where it is used, and not where a variable is given
// its value. A picture has its own.
function hasOwnColour({ property, value }: Declaration): boolean {
  return (
    !property.startsWith('--') &&
    /#[\da-f]{3}|\b(rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(|(?<![\w-])(black|white|gr[ae]y|red|green|blue)\b/i.test(
      value.replaceAll(/url\("[^"]*"\)/g, ''),
    )
  )
}

// What every look gives a value: the shared stylesheets read these and
// give them none.
const EVERY_LOOK_SETS = [
  '--accent-soft',
  '--chrome',
  '--desk',
  '--edge',
  '--field-edge',
  '--ink',
  '--on-pressed',
  '--paper',
  '--round',
  '--round-large',
  '--round-small',
  '--small-case',
  '--small-font',
  '--small-spacing',
  '--soft',
  '--sticker-most',
  '--text-label',
  '--warn',
]

// What each look's own stylesheets hold together, the one named for it and
// those in its folder, and what the stylesheets shared by every look hold.
async function stylesheets(): Promise<{
  looks: Map<string, string>
  shared: string
}> {
  const looks = new Map<string, string>()
  let shared = ''
  const names: string[] = []
  for await (const name of glob('**/*.css', { cwd: SOURCE })) names.push(name)
  for (const name of names.toSorted()) {
    const css = await readFile(SOURCE + name, 'utf8')
    const [, look] = /^looks\/(\w+)[./]/.exec(name) ?? []
    if (look) looks.set(look, (looks.get(look) ?? '') + css)
    else shared += css
  }
  return { looks, shared }
}

// The variables a stylesheet gives a value, anywhere in it.
function variablesSet(css: string): string[] {
  return declarationsIn(css)
    .map(({ property }) => property)
    .filter((property) => property.startsWith('--'))
}

// The variables a stylesheet reads with nothing to fall back on.
function variablesRead(css: string): string[] {
  return [...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, name = '']) => name)
}

test('every look gives a value to each variable the shared stylesheets leave to a look', async () => {
  const { looks } = await stylesheets()
  assert.deepEqual([...looks.keys()], ['label', 'riso', 'sheer'])
  for (const [look, css] of looks) {
    const [, own = ''] =
      new RegExp(`\\n\\[data-look='${look}'\\] \\{([^}]*)\\}`).exec(css) ?? []
    const set = variablesSet(`{${own}}`)
    assert.deepEqual(
      EVERY_LOOK_SETS.filter((variable) => !set.includes(variable)),
      [],
      `${look} does not set these`,
    )
  }
})

test('no stylesheet reads a variable that nothing it is shown with sets', async () => {
  const { looks, shared } = await stylesheets()
  const setByAll = [...variablesSet(shared), ...EVERY_LOOK_SETS]
  assert.deepEqual(
    variablesRead(shared).filter((name) => !setByAll.includes(name)),
    [],
  )
  // A look reads what all share and what it sets itself, never what
  // another look sets.
  for (const [look, css] of looks) {
    const known = [...setByAll, ...variablesSet(css)]
    assert.deepEqual(
      variablesRead(css).filter((name) => !known.includes(name)),
      [],
      look,
    )
  }
})

test('every gap, padding, and margin is a step of the scale', async () => {
  // The desk and the paper take more on a wide window, and the paper ends
  // with room to scroll its last line up. What is typed in the search ends
  // before the order of the library, which stands in its box.
  assert.deepEqual(await strays(isOffScale), [
    'library.css: padding-right: var(--order-width)',
    'score.css: margin: 0 auto 40dvh',
    'score.css: padding: var(--space-24) clamp(var(--space-8), 2.5vw, 32px) 0',
    'score.css: padding: var(--space-24) clamp(var(--space-8), 2.5vw, 32px) calc(2 * var(--space-24))',
  ])
})

test('every colour is a variable', async () => {
  assert.deepEqual(await strays(hasOwnColour), [])
})

test('a length of its own, a negative one, and a sum are off the scale, and a named colour is a colour', () => {
  const css = `a { padding: 7px; margin-left: -7px; gap: 0.3rem; }
    b { padding: 1em 5%; margin: calc(var(--space-8) * 1.5); }
    c { padding: var(--control); row-gap: 13px; }
    d { padding: 0 var(--space-8); margin: 0 auto; gap: var(--space-2); }
    e { color: rgb(0 0 0); background: white; fill: #abc; --own: #abc; }
    f { color: var(--ink); white-space: nowrap; }`
  const all = declarationsIn(css)
  assert.deepEqual(
    all.filter(isOffScale).map(({ value }) => value),
    [
      ...['7px', '-7px', '0.3rem', '1em 5%', 'calc(var(--space-8) * 1.5)'],
      ...['var(--control)', '13px'],
    ],
  )
  assert.deepEqual(
    all.filter(hasOwnColour).map(({ value }) => value),
    ['rgb(0 0 0)', 'white', '#abc'],
  )
})
