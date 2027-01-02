// The looks the app can wear. Each is a stylesheet of its own, fetched
// when the look is first shown, so the app starts with only the one it
// wears.

import { loadFonts } from './fonts.ts'

export const LOOK_NAMES = ['label', 'riso', 'sheer', 'material'] as const

export type LookName = (typeof LOOK_NAMES)[number]

// The look a new browser wears on a computer, and one whose own can't be
// fetched.
export const FALLBACK: LookName = 'label'

// The kinds of the see-through look: frosted, or clearer.
export const SHEER_KINDS = ['vellum', 'glass'] as const

export type SheerKind = (typeof SHEER_KINDS)[number]

export const LOOKS: Record<
  LookName,
  {
    name: string
    // Whether its ground is light, or light or dark as the user chooses.
    ground: 'light' | 'either'
    stylesheet: () => Promise<unknown>
    // Its own face, when it has one, as CSS names a font.
    font?: string
    // The stylesheet of each of its kinds, when it has kinds.
    kinds?: Record<SheerKind, () => Promise<unknown>>
  }
> = {
  // After a record's printed label.
  label: {
    name: 'Label',
    ground: 'either',
    stylesheet: () => import('./looks/label.css'),
  },
  // After a two-colour print from a risograph.
  riso: {
    name: 'Riso',
    ground: 'light',
    stylesheet: () => import('./looks/riso.css'),
    font: "1rem 'Bricolage Grotesque'",
  },
  // After what lies over a drawing and lets it show: bars, sheets, and
  // buttons that are round and see-through, as a phone's own are.
  sheer: {
    name: 'Sheer',
    ground: 'either',
    stylesheet: () => import('./looks/sheer.ts'),
    kinds: {
      vellum: () => import('./looks/sheer/vellum.css'),
      glass: () => import('./looks/sheer/glass.css'),
    },
  },
  // After an Android app, as Google's Material 3 draws one: tones made from
  // the one colour, round buttons, and sheets that cast a shadow.
  material: {
    name: 'Material',
    ground: 'either',
    stylesheet: () => import('./looks/material.css'),
  },
}

// Fetches a look's stylesheet, and that of its kind where it has kinds, which
// the browser does once.
export async function loadLook(look: LookName, kind: SheerKind): Promise<void> {
  const { stylesheet, kinds } = LOOKS[look]
  await Promise.all([stylesheet(), kinds?.[kind]()])
}

// Fetches what a look is worn with: its stylesheet, and then its font.
export async function wearLook(look: LookName, kind: SheerKind): Promise<void> {
  await loadLook(look, kind)
  const { font } = LOOKS[look]
  if (font) await loadFonts([font])
}

// Fetches every look's stylesheet, for the pictures of them in Options.
export function loadEveryLook(kind: SheerKind): Promise<void[]> {
  return Promise.all(LOOK_NAMES.map((look) => loadLook(look, kind)))
}
