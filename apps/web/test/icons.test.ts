// The icons the page and the manifest name, which a browser that can't use
// one passes over without a word.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const PUBLIC = new URL('../public/', import.meta.url)

// What the head of a PNG says: its width and height, and whether any of it
// can be seen through.
async function readPng(
  name: string,
): Promise<{ sizes: string; isOpaque: boolean }> {
  const file = await readFile(new URL(name, PUBLIC))
  assert.equal(file.toString('latin1', 1, 4), 'PNG')
  const colourType = file.readUInt8(25)
  return {
    sizes: `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`,
    // Red, green, and blue, with no fourth channel.
    isOpaque: colourType === 2,
  }
}

test('each icon in the manifest is as large as it says, and the one Android cuts to a shape has no hole for the wallpaper', async () => {
  const manifest = JSON.parse(
    await readFile(new URL('manifest.webmanifest', PUBLIC), 'utf8'),
  ) as { icons: { src: string; sizes: string; purpose: string }[] }
  assert.deepEqual(
    manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`),
    ['192x192 any', '512x512 any', '512x512 maskable'],
  )
  for (const { src, sizes, purpose } of manifest.icons) {
    const png = await readPng(src)
    assert.equal(png.sizes, sizes, src)
    if (purpose === 'maskable') assert.ok(png.isOpaque, src)
  }
})

test('the page names an opaque icon of 180 pixels for an iPhone, and one of 32 for a tab', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const named = (link: string) =>
    new RegExp(`<link rel="${link}" href="([^"]+\\.png)"`).exec(page)?.[1] ?? ''
  assert.deepEqual(await readPng(named('apple-touch-icon')), {
    sizes: '180x180',
    isOpaque: true,
  })
  assert.equal((await readPng(named('icon'))).sizes, '32x32')
})
