// A list: scores to go through in an order, as for a lesson or an evening's
// practice. It names its scores and holds none, so a score can be in several
// lists, and taking one out of a list deletes nothing. A book that was cut into
// pieces is a list too, under the book's own id: the library shows it as one
// row, with its pieces under it and nowhere else.

export type ScoreList = {
  id: string
  name: string
  // The ids of its scores, in its order, each once.
  scores: string[]
  // For a book alone: the scores that are its own, which a score that was only
  // put in it is not.
  book?: {
    // Those that were cut from it, or made of one that was.
    pieces: string[]
    // The one that is all of its pages, if there is one. It is none of the
    // list's scores.
    whole?: string
    // The name its pieces have in their titles, where that is not its own.
    titled?: string
    // Whether a person gave it its name, which then never goes out of sight.
    isNamed?: true
    // Whether only the names of its scores say that they were read of a book.
    // A person may have made such a list of their own, so deleting it deletes
    // none of them.
    isGuessed?: true
  }
}

// What a list needs to know of a score of the library.
type Kept = { id: string; title: string; deleted?: number }

export function newList(id: string, name: string): ScoreList {
  return { id, name, scores: [] }
}

// The list with a score at its end, or as it is when it has the score.
export function withScore(list: ScoreList, score: string): ScoreList {
  return list.scores.includes(score)
    ? list
    : { ...list, scores: [...list.scores, score] }
}

export function withoutScore(list: ScoreList, score: string): ScoreList {
  return { ...list, scores: list.scores.filter((id) => id !== score) }
}

// A list once some scores are gone for good, itself where it had none of them,
// or nothing for a book whose last score went. A book with no piece left, but
// with scores that were put in it, is a list like any other.
export function withoutGone(
  list: ScoreList,
  gone: ReadonlySet<string>,
): ScoreList | undefined {
  const { book, ...plain } = list
  const { pieces: own = [], whole = '' } = book ?? {}
  if (![...list.scores, ...own, whole].some((id) => gone.has(id))) return list
  const isLeft = (id: string) => !gone.has(id)
  const scores = list.scores.filter(isLeft)
  if (!book) return { ...plain, scores }
  if (scores.length === 0 && list.scores.length > 0) return undefined
  const pieces = own.filter(isLeft)
  if (pieces.length === 0) return { ...plain, scores }
  const { whole: _, ...rest } = book
  const hasWhole = book.whole !== undefined && isLeft(whole)
  return {
    ...plain,
    scores,
    book: { ...rest, pieces, ...(hasWhole && { whole }) },
  }
}

// A book with a score that was made of one of its pieces, which then stands
// after that piece. Any other list, and a book without the piece, is as it was.
export function withMade(
  list: ScoreList,
  piece: string,
  made: string,
): ScoreList {
  if (!list.book?.pieces.includes(piece)) return list
  const at = list.scores.indexOf(piece)
  if (at === -1) return list
  return {
    ...list,
    scores: list.scores.toSpliced(at + 1, 0, made),
    book: { ...list.book, pieces: [...list.book.pieces, made] },
  }
}

// What a piece of a book is called under the book's own name: `No. 3` of
// “Evening studies, No. 3”, and `Copy of No. 3` of a copy of it.
export function nameIn(book: string, title: string): string {
  const [, copy = '', original = title] = /^(Copy of )?(.*)$/s.exec(title) ?? []
  const start = `${book}, `
  return original.length > start.length && original.startsWith(start)
    ? copy + original.slice(start.length)
    : title
}

// The name that a book's pieces have in their titles.
export function titledAs({ name, book }: ScoreList): string {
  return book?.titled ?? name
}

// The list with a score moved to where another of its scores is, which then
// follows it or goes before it, as the score came from before or after.
export function withScoreAt(
  list: ScoreList,
  score: string,
  place: string,
): ScoreList {
  const from = list.scores.indexOf(score)
  const to = list.scores.indexOf(place)
  if (from === -1 || to === -1 || from === to) return list
  return {
    ...list,
    scores: list.scores.toSpliced(from, 1).toSpliced(to, 0, score),
  }
}

// The scores of a list that the library has, in the list's order. One that
// was deleted is left out, and is in its place again if it is put back.
export function scoresOf<Score extends Kept>(
  list: ScoreList,
  library: Score[],
): Score[] {
  return list.scores
    .map((id) => library.find((score) => score.id === id))
    .filter((score) => score !== undefined)
    .filter(({ deleted }) => deleted === undefined)
}

// The title of a score of a book once the book is called something else: one that
// has the book's name has the new one, and any other stays.
export function retitled(title: string, from: string, to: string): string {
  if (title === from) return to
  return nameIn(from, title) === title
    ? title
    : title.replace(`${from}, `, () => `${to}, `)
}

// Where a score is in a list of them: its number from 1, how many there are,
// and the scores on either side of it.
export type Place<Score> = {
  number: number
  count: number
  previous: Score | undefined
  next: Score | undefined
}

// Where a score is among those of a list, or nothing for one that is not.
export function placeOf<Score extends Kept>(
  scores: Score[],
  score: string,
): Place<Score> | undefined {
  const index = scores.findIndex(({ id }) => id === score)
  if (index === -1) return undefined
  return {
    number: index + 1,
    count: scores.length,
    previous: scores[index - 1],
    next: scores[index + 1],
  }
}

const IN_LIST = '#/list/'

// The address of a list's own page, or of one of its scores read in it.
export function listAddress(list: string, score?: string): string {
  const page = IN_LIST + encodeURIComponent(list)
  return score === undefined ? page : `${page}/${encodeURIComponent(score)}`
}

// What an address names of a list: the list, and the score read in it when
// it names one.
export function listedAt(
  address: string,
): { list: string; score?: string } | undefined {
  if (!address.startsWith(IN_LIST)) return undefined
  const [list, score] = address
    .slice(IN_LIST.length)
    .split('/')
    .map(decodeURIComponent)
  if (!list) return undefined
  return score ? { list, score } : { list }
}
