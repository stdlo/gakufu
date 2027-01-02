// The features being tried, which an admin of the server a person syncs with can
// have off, on for themselves, or on for everyone. `features.ts` says of each
// whether it is on.

export type Feature = {
  title: string
  // What it does, in one plain sentence.
  does: string
  // Whether it is on where no server has said.
  isOn: boolean
}

// A feature that became a part of the app, or is gone, leaves this list, and
// its name is never used for another: a server may still have what was set.
export const FEATURES = {
  compareMeasures: {
    title: 'Compare with the page',
    does: 'Tick each measure you compared with its original page.',
    isOn: false,
  },
} satisfies Record<string, Feature>

export type FeatureName = keyof typeof FEATURES
