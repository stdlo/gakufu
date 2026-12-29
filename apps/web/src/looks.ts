// The looks the app can wear. Each is a stylesheet of its own, fetched
// when the look is first shown, so the app starts with only the one it
// wears.

import bricolage from './looks/fonts/bricolage-grotesque-latin-wght-normal.woff2?url'
import jost from './looks/fonts/jost-latin-wght-normal.woff2?url'

export const LOOK_NAMES = ['label', 'plain', 'treatise', 'riso'] as const

export type LookName = (typeof LOOK_NAMES)[number]

// The look a new browser wears, and one whose own can't be fetched.
export const FALLBACK: LookName = 'label'

export const LOOKS: Record<
  LookName,
  {
    name: string
    // Whether its ground is light, or light or dark as the user chooses.
    ground: 'light' | 'either'
    stylesheet: () => Promise<unknown>
    // Its own face, when it has one: as CSS names a font, and its file.
    font?: { face: string; file: string }
  }
> = {
  // After a record's printed label.
  label: {
    name: 'Label',
    ground: 'either',
    stylesheet: () => import('./looks/label.css'),
  },
  plain: {
    name: 'Plain',
    ground: 'either',
    stylesheet: () => import('./looks/plain.css'),
  },
  // After a graphic score of the 1960s.
  treatise: {
    name: 'Treatise',
    ground: 'either',
    stylesheet: () => import('./looks/treatise.css'),
    font: { face: '1rem Jost', file: jost },
  },
  // After a two-colour print from a risograph.
  riso: {
    name: 'Riso',
    ground: 'light',
    stylesheet: () => import('./looks/riso.css'),
    font: { face: "1rem 'Bricolage Grotesque'", file: bricolage },
  },
}

// How long a look waits for its font. After that its words are in the
// system's face, until the font is there.
const FONT_WAIT = 1500

// Fetches a look's stylesheet, which the browser does once.
export async function loadLook(look: LookName): Promise<void> {
  await LOOKS[look].stylesheet()
}

// Fetches what a look is worn with: its stylesheet, and then its font, so
// that its words are seldom shown first in another face. A font that can't
// be fetched leaves the look in the system's.
export async function wearLook(look: LookName): Promise<void> {
  await loadLook(look)
  const { font } = LOOKS[look]
  if (!font) return
  await Promise.race([
    document.fonts.load(font.face).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT)),
  ])
}

// Fetches every look's stylesheet, for the pictures of them in Options.
export function loadEveryLook(): Promise<void[]> {
  return Promise.all(LOOK_NAMES.map(loadLook))
}

// Asks for a look's font again once the service worker answers for the
// page, which keeps what it is asked for. One fetched before that, on a
// first visit, was not kept, and would be missing with no network.
export function keepFont(look: LookName): void {
  const { font } = LOOKS[look]
  if (font) void fetch(font.file).catch(() => undefined)
}
