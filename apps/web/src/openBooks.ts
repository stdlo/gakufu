// The books that are open in the library on this device, by id.

import { storedIds } from './storedIds.ts'

const open = storedIds('gakufu.openBooks')

export const openBooks = open.all
export const keepOpen = open.keep
