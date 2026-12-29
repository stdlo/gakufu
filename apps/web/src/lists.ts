// A list: scores to go through in an order, as for a lesson or an evening's
// practice. It names its scores and holds none, so a score can be in several
// lists, and taking one out of a list deletes nothing.

export type ScoreList = {
  id: string
  name: string
  // The ids of its scores, in its order, each once.
  scores: string[]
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
