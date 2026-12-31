// What makes, shows, and changes the books in the library, in files of its own
// that are fetched when one is first used.

import './pages.css'

export { isWrittenOn } from '@gakufu/pages'
export { duplicatePiece } from './changeBooks.ts'
export { CutScreen } from './CutScreen.tsx'
export { openCutting } from './cutting.ts'
export { PagesWorker } from './drawing.ts'
export { KeepPages } from './KeepPages.tsx'
export {
  deleteSecondBook,
  duplicateBook,
  gatherAgain,
  gatherBooks,
  renameBook,
} from './wholeBook.ts'
export { loadMarks } from './keptMarks.ts'
export { PagesScreen } from './PagesScreen.tsx'
