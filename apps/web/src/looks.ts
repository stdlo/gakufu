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
  },
  // After a two-colour print from a risograph.
  riso: {
    name: 'Riso',
    ground: 'light',
    stylesheet: () => import('./looks/riso.css'),
  },
}

// Fetches a look's stylesheet, which the browser does once.
export async function loadLook(look: LookName): Promise<void> {
  await LOOKS[look].stylesheet()
}

// Fetches every look, for the pictures of them in Options.
export function loadEveryLook(): Promise<void[]> {
  return Promise.all(LOOK_NAMES.map(loadLook))
}
