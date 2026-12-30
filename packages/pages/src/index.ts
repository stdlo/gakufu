export {
  linesOn,
  pagesUnder,
  partsOf,
  shownOf,
  sizeOf,
  type Book,
  type BookPage,
  type Box,
  type Cleaning,
  type PagesPiece,
  type Part,
} from './book.ts'
export {
  cutAt,
  endedAt,
  joined,
  movedTo,
  namesIn,
  partsBetween,
  partsOfPieces,
  piecesFound,
  placeFrom,
  placesIn,
  titleIn,
  withScore,
  type Cutting,
  type Piece,
  type Place,
} from './cuts.ts'
export { linesThatBegin } from './linesThatBegin.ts'
export {
  curveThrough,
  framedAround,
  INK_COLOURS,
  INKS,
  isTouched,
  isWrittenOn,
  pathThrough,
  placesOn,
  pointsOf,
  strokesIn,
  type Ink,
  type Places,
  type Point,
  type Stroke,
} from './marks.ts'
export { screensFor, type Placed, type Screen, type Size } from './screens.ts'
export { framed } from './margins.ts'
export { addedTurns, type Turn } from './picture.ts'
export {
  doneAgain,
  NOTHING_WRITTEN,
  stepped,
  strokesOn,
  takenBack,
  type Changed,
  type Step,
  type Writing,
} from './writing.ts'
