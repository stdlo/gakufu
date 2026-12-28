// What the words over a measure say about how fast it is played.

// The tempo each word is played at when no number is printed with it, in
// quarter notes a minute: the ones MuseScore gives the tempo marks of its
// palette. A longer word stands before the one it starts with.
const USUAL_TEMPOS: [string, number][] = [
  ['prestissimo', 200],
  ['presto', 187],
  ['vivace', 172],
  ['allegretto', 116],
  ['allegro', 144],
  ['moderato', 114],
  ['andantino', 94],
  ['andante', 92],
  ['adagio', 71],
  ['larghetto', 63],
  ['largo', 50],
  ['lento', 52.5],
  ['grave', 35],
]

export type TempoChange = 'slower' | 'faster'

// How many times as fast the music is by the end of a ritardando and of
// an accelerando: MuseScore's.
export const TEMPO_CHANGE_FACTORS: Record<TempoChange, number> = {
  slower: 0.75,
  faster: 1.33,
}

export type TempoWordsMeaning =
  | { kind: 'tempo'; tempo: number }
  | { kind: 'change'; change: TempoChange }
  | { kind: 'aTempo' }

const SLOWER = /^(rit|ritard|ritardando|rall|rallentando)\b/
const FASTER = /^(accel|accelerando)\b/

// What tempo words mean for the playing, or undefined for words that name
// no speed of their own, such as "Con moto".
export function readTempoWords(words: string): TempoWordsMeaning | undefined {
  const said = words.trim().toLowerCase()
  if (said === 'a tempo') return { kind: 'aTempo' }
  if (SLOWER.test(said)) return { kind: 'change', change: 'slower' }
  if (FASTER.test(said)) return { kind: 'change', change: 'faster' }
  const usual = USUAL_TEMPOS.find(([word]) => said.startsWith(word))
  return usual ? { kind: 'tempo', tempo: usual[1] } : undefined
}

// Tempo words are no longer than this, a line's worth.
export const MOST_TEMPO_WORDS = 60

// Whether a measure may hold these words: they say a speed themselves, or
// stand with a number that does.
export function areTempoWords(words: string, tempo: number | undefined) {
  return (
    words.trim() === words &&
    words.length > 0 &&
    words.length <= MOST_TEMPO_WORDS &&
    (tempo !== undefined || readTempoWords(words) !== undefined)
  )
}
