// What the words over a measure say about how fast it is played.

// The tempo each word is played at when no number is printed with it, in
// quarter notes a minute: the ones MuseScore gives the tempo marks of its
// palette.
const USUAL_TEMPOS = new Map([
  ['grave', 35],
  ['largo', 50],
  ['lento', 52.5],
  ['larghetto', 63],
  ['adagio', 71],
  ['andante', 92],
  ['andantino', 94],
  ['moderato', 114],
  ['allegretto', 116],
  ['allegro', 144],
  ['vivace', 172],
  ['presto', 187],
  ['prestissimo', 200],
])

// The words of a gradual change, and how many times as fast the music is by
// its end: MuseScore's amounts. It takes a ritenuto for a ritardando, and so
// do these.
const CHANGES: [RegExp, number][] = [
  [/\b(rit|riten|ritenuto|ritard|ritardando)\b/, 0.75],
  [/\b(rall|rallent|rallentando)\b/, 0.75],
  [/\b(allarg|allargando|lentando)\b/, 0.75],
  [/\b(accel|accelerando)\b/, 1.33],
  [/\bprecipitando\b/, 1.15],
  [/\bstringendo\b/, 1.5],
]
const NO_CHANGE = /\b(senza|non|without|no)\b/

export type TempoWordsMeaning =
  // A speed of their own.
  | { kind: 'tempo'; tempo: number }
  // A gradual change to so many times the tempo.
  | { kind: 'change'; factor: number }
  // Back to the last tempo set, or to the first of the score.
  | { kind: 'aTempo' }
  | { kind: 'tempoPrimo' }

// What tempo words mean for the playing, or undefined for words that give no
// speed, such as "Con moto" and "Moderately".
export function readTempoWords(words: string): TempoWordsMeaning | undefined {
  const said = words.trim().toLowerCase()
  if (/^(a )?tempo (primo|i|1)(?![\p{L}\d])/u.test(said)) {
    return { kind: 'tempoPrimo' }
  }
  if (/^a tempo\b/.test(said)) return { kind: 'aTempo' }
  const [first = ''] = said.split(/[^\p{L}]/u)
  const tempo = USUAL_TEMPOS.get(first)
  if (tempo !== undefined) return { kind: 'tempo', tempo }
  const change = CHANGES.find(([pattern]) => pattern.test(said))
  return change && !NO_CHANGE.test(said)
    ? { kind: 'change', factor: change[1] }
    : undefined
}

// The beginnings of words that are about speed, whether or not they give one.
// MuseScore takes a file's words for a tempo by most of these.
const ABOUT_SPEED = new RegExp(
  '\\b(adag|alleg|andant|brisk|faster?\\b|grave|larg|lento|lively|maestoso|' +
    'moderat|mosso|moto|prest|quick|rubato|slow|tempo|vivac|vivo)',
  'i',
)

// Whether words that a file prints over the staff are tempo words.
export function areAboutSpeed(words: string): boolean {
  return readTempoWords(words) !== undefined || ABOUT_SPEED.test(words)
}

// Tempo words are no longer than this, a line's worth.
export const MOST_TEMPO_WORDS = 60

// Whether a measure may hold these words.
export function areTempoWords(words: string): boolean {
  return (
    words.trim() === words &&
    words.length > 0 &&
    words.length <= MOST_TEMPO_WORDS
  )
}
