// The looks the app can wear. Each is a stylesheet of its own, fetched
// when the look is first shown, so the app starts with only the one it
// wears.

import { loadFonts } from './fonts.ts'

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
    // Its own face, when it has one, as CSS names a font.
    font?: string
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
    font: '1rem Jost',
  },
  // After a two-colour print from a risograph.
  riso: {
    name: 'Riso',
    ground: 'light',
    stylesheet: () => import('./looks/riso.css'),
    font: "1rem 'Bricolage Grotesque'",
  },
}

// Fetches a look's stylesheet, which the browser does once.
export async function loadLook(look: LookName): Promise<void> {
  await LOOKS[look].stylesheet()
}

// Fetches what a look is worn with: its stylesheet, and then its font.
export async function wearLook(look: LookName): Promise<void> {
  await loadLook(look)
  const { font } = LOOKS[look]
  if (font) await loadFonts([font])
}

// Fetches every look's stylesheet, for the pictures of them in Options.
export function loadEveryLook(): Promise<void[]> {
  return Promise.all(LOOK_NAMES.map(loadLook))
}
