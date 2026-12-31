import { Refusals, type Held } from '@gakufu/place'

// What the server refused of this browser's, or the browser could not store,
// whatever asked it: syncing, sending files, and fetching them.
export const refusals = new Refusals()

// What syncing read and this browser could not store, by the score's id.
export const unstored = new Map<string, Held>()
