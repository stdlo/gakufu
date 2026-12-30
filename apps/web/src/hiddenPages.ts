// The scores whose original pages were hidden by hand on this device, by id.

import { storedIds } from './storedIds.ts'

const hidden = storedIds('gakufu.pagesHidden')

export function isHiddenByHand(id: string): boolean {
  return hidden.all().includes(id)
}

export const keepHidden = hidden.keep
