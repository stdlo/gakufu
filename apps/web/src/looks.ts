// The looks the app can wear. Each is a stylesheet of its own, fetched
// when the look is first shown, so the app starts with only the one it
// wears.

export const LOOK_NAMES = ['label', 'plain', 'treatise', 'riso'] as const

export type LookName = (typeof LOOK_NAMES)[number]

export const LOOKS: Record<
  LookName,
  {
    name: string
    // Whether its ground is light, or light or dark as the owner chooses.
    ground: 'light' | 'either'
    stylesheet: () => Promise<unknown>
    // Its own face, as CSS names a font, when it has one.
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

// Fetches what a look is worn with: its stylesheet, and then its font, so
// that its words are never shown first in another face. A font that can't
// be fetched leaves the look in the system's.
export async function wearLook(look: LookName): Promise<void> {
  await loadLook(look)
  const { font } = LOOKS[look]
  if (font) await document.fonts.load(font).catch(() => undefined)
}

// Fetches every look's stylesheet, for the pictures of them in Options.
export function loadEveryLook(): Promise<void[]> {
  return Promise.all(LOOK_NAMES.map(loadLook))
}
