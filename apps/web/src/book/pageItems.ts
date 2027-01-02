import type { SheetItem } from '../Menu.tsx'
import { pieceItems } from '../pieceItems.ts'

// What is done with a whole score that is pages, from its row in the library and
// from its own sheet.
export function pageItems(does: {
  savePdf: () => void
  // Opens the page that it is cut apart on.
  cut: () => void
  duplicate: () => void
}): SheetItem[] {
  return pieceItems({
    copies: [{ label: 'PDF', picture: 'sheet', run: does.savePdf }],
    turns: [{ label: 'Cut into pieces', picture: 'split', run: does.cut }],
    duplicate: does.duplicate,
  })
}
