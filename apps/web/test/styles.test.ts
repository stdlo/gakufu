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

// A gap, a padding, or a margin that is not made of steps of the scale alone.
function isOffScale({ property, value }: Declaration): boolean {
  return (
    /^((row-|column-)?gap|(padding|margin)(-.*)?)$/.test(property) &&
    value.split(' ').some((part) => !/^(0|auto|var\(--space-\d+\))$/.test(part))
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

test('every gap, padding, and margin is a step of the scale', async () => {
  // The desk and the paper take more on a wide window, and the paper ends
  // with room to scroll its last line up.
  assert.deepEqual(await strays(isOffScale), [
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
