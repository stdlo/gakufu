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
  assert.deepEqual([...looks.keys()], ['label', 'material', 'riso', 'sheer'])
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

// The selectors of every rule of a stylesheet, each after those of the rules
// it is nested in, from the outermost on.
function selectorsIn(css: string): string[][] {
  const plain = css.replaceAll(/\/\*[^]*?\*\//g, '')
  const found: string[][] = []
  const open: string[] = []
  let text = ''
  for (const character of plain) {
    if (character === '{') {
      open.push(text.trim().replaceAll(/\s+/g, ' '))
      const rules = open.filter((selector) => !selector.startsWith('@'))
      if (!open.at(-1)?.startsWith('@')) found.push(rules)
      text = ''
    } else if (character === '}' || character === ';') {
      if (character === '}') open.pop()
      text = ''
    } else {
      text += character
    }
  }
  return found
}

// Where the bracket that opens at `from` closes.
function closeOf(selector: string, from: number): number {
  let depth = 0
  for (let index = from; index < selector.length; index += 1) {
    if (selector[index] === '(') depth += 1
    if (selector[index] === ')' && --depth === 0) return index
  }
  return selector.length
}

// What of a selector comes after the compound that `from` is in: nothing
// where it ends with that compound, or is one of a list that does.
function afterCompound(selector: string, from: number): string {
  let depth = 0
  for (let index = from; index < selector.length; index += 1) {
    const character = selector[index] ?? ''
    if (character === '(') depth += 1
    else if (character === ')') depth -= 1
    if (depth < 0 || (depth === 0 && /[\s>+~,]/.test(character))) {
      return selector.slice(index).replace(/^[\s)]*(,.*)?$/, '')
    }
  }
  return ''
}

// Whether a rule has the browser go through much of the page again at every
// change in it. One does that tells an element by what is in it, with
// `:has()`, and styles something under or beside that element; and one that
// so tells the root or the body, or an editor by more than its own children,
// since a score is inside those.
function looksThroughThePage(rules: string[]): boolean {
  const own = rules.at(-1) ?? ''
  const isUnderOne = rules.slice(0, -1).some((rule) => rule.includes(':has('))
  const isSameElement = own.startsWith('&') && afterCompound(own, 1) === ''
  if (isUnderOne && !isSameElement) return true
  for (const { index } of own.matchAll(/:has\(/g)) {
    const end = closeOf(own, index + 4)
    const told = own
      .slice(0, index)
      .split(/[\s>+~,(]+(?=[^\s>+~,(]*$)/)
      .at(-1)
    const inside = own.slice(index + 5, end).trim()
    if (afterCompound(own, end + 1) !== '') return true
    if (/^(:root|html|body)(?![\w-])/.test(told ?? '')) return true
    if (/^\.editor(?![\w-])/.test(told ?? '') && !inside.startsWith('>')) {
      return true
    }
  }
  return false
}

test('no rule has the browser go through the page at every change in it', async () => {
  const found: string[] = []
  for await (const name of glob('**/*.css', { cwd: SOURCE })) {
    const css = await readFile(SOURCE + name, 'utf8')
    for (const rules of selectorsIn(css).filter(looksThroughThePage)) {
      found.push(`${name}: ${rules.join(' { ')}`)
    }
  }
  assert.deepEqual(found, [])
})

test('a rule goes through the page that styles what is under or beside an element told by what is in it, or so tells the root, the body, or an editor by more than its children', () => {
  const css = `.bar:has(> .middle) > .end { margin: 0; }
    .hand:has(.notes) { gap: 0; > header { gap: 0; } }
    .hand > .ways, .hand:has(.neck) > .ways { order: 1; }
    :root[data-pointer]:has(.editor) body { overflow: hidden; }
    body:has(.library) { margin: 0; }
    .editor:has(.issues) { margin: 0; }
    .circle-middle { .circle:has([data-lit]) > & { margin: 0; } }
    @media screen { .status:has(.notice) :is(.hints, .said) { margin: 0; } }
    .hand:has(.notes) { gap: 0; &[data-low] { gap: 0; } }
    .words > .hints:has(+ .said), .tile:not(:has(.picture)) { margin: 0; }
    a:has(> .title):has(> :is(.icon, input)) { margin: 0; }
    :is(button:not(.side :has(svg)), .tool) { &:active:not(:disabled, .off) { margin: 0; } }
    .editor:not(:has(> .foot > :not(:empty))) { margin: 0; }
    .work > .stage:has(~ [data-at='left']) { margin: 0; }`
  assert.deepEqual(
    selectorsIn(css)
      .filter(looksThroughThePage)
      .map((rules) => rules.join(' { ')),
    [
      '.bar:has(> .middle) > .end',
      '.hand:has(.notes) { > header',
      '.hand > .ways, .hand:has(.neck) > .ways',
      ':root[data-pointer]:has(.editor) body',
      'body:has(.library)',
      '.editor:has(.issues)',
      '.circle-middle { .circle:has([data-lit]) > &',
      '.status:has(.notice) :is(.hints, .said)',
    ],
  )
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
