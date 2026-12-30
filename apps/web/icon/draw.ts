// Draws the PNGs in `public/icons` from the app's two icons, `icon.svg`
// beside this file and the simpler one for a browser's tab,
// `public/icon.svg`: `node apps/web/icon/draw.ts`, after either is changed.

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { launch } from '@gakufu/test-browser'

const APP = new URL('icon.svg', import.meta.url)
const TAB = new URL('../public/icon.svg', import.meta.url)
const DRAWN = new URL('../public/icons/', import.meta.url)

// The part of the app's icon that is the label and the ring round it, in
// shares of its width: a desktop shows an icon as it is, so there the label
// is alone and as large as it can be.
const LABEL = { from: 24 / 512, width: 464 / 512 }

type Icon = { name: string; from: URL; size: number; isLabelAlone?: boolean }

const ICONS: Icon[] = [
  { name: 'apple-touch.png', from: APP, size: 180 },
  { name: 'maskable-512.png', from: APP, size: 512 },
  { name: '192.png', from: APP, size: 192, isLabelAlone: true },
  { name: '512.png', from: APP, size: 512, isLabelAlone: true },
  { name: 'tab-32.png', from: TAB, size: 32 },
]

// A page as large as the icon, with the drawing over all of it, or the
// drawing's label over all of it and nothing round the label.
function pageOf(svg: string, { size, isLabelAlone }: Icon): string {
  const width = isLabelAlone ? size / LABEL.width : size
  const shift = isLabelAlone ? -LABEL.from * width : 0
  return `<style>
      body { margin: 0; }
      div { height: ${size}px; overflow: hidden; border-radius: ${isLabelAlone ? '50%' : 0}; }
      svg { display: block; width: ${width}px; margin: ${shift}px; }
    </style>
    <div>${svg}</div>`
}

const browser = await launch()
const page = await browser.newPage()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  await page.setContent(pageOf(await readFile(icon.from, 'utf8'), icon))
  await page.screenshot({
    path: fileURLToPath(new URL(icon.name, DRAWN)),
    omitBackground: true,
  })
}
await browser.close()
