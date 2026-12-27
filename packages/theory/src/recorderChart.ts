// Recorder fingerings, transcribed by script from Dolmetsch Musical
// Instruments' published charts, never from memory. Check every note
// against a real instrument before relying on it.
//
// Baroque: https://www.dolmetsch.com/textfingeringchart.htm, compared with
// https://www.dolmetsch.com/efingeringchart.pdf
// German: https://www.dolmetsch.com/gfingeringchart.pdf
// Terms, as both PDFs print them: "© 2001 Dolmetsch Musical Instruments,
// Haslemere, Surrey, England. This fingering chart may be freely copied".
//
// Yamaha's soprano charts finger some notes differently. In baroque: A#
// in octave 2 and C# in octave 3. In German: G# in octave 1, and D#, G#,
// and A# in octave 2.
//
// The German chart has no note a semitone below its highest, so neither
// has this file.

export type ChartRow = {
  note: string
  // The chart's own octave number, which goes up at the instrument's
  // lowest note: F on an alto, not C.
  octave: number
  // The thumb hole, then holes 1 to 7. x is closed and o is open. A slash
  // is a half-open thumb hole, or one closed of the pair that makes up
  // hole 6 or 7.
  holes: string
  // The open end of the recorder is stopped.
  bellClosed?: true
  // A second way to play the note in the row above.
  alternative?: true
}

export const SOPRANO_BAROQUE: ChartRow[] = [
  { note: 'C', octave: 1, holes: 'xxxxxxxx' },
  { note: 'C#', octave: 1, holes: 'xxxxxxx/' },
  { note: 'D', octave: 1, holes: 'xxxxxxxo' },
  { note: 'D#', octave: 1, holes: 'xxxxxx/o' },
  { note: 'E', octave: 1, holes: 'xxxxxxoo' },
  { note: 'F', octave: 1, holes: 'xxxxxoxx' },
  { note: 'F#', octave: 1, holes: 'xxxxoxxo' },
  { note: 'G', octave: 1, holes: 'xxxxoooo' },
  { note: 'G#', octave: 1, holes: 'xxxoxx/o' },
  { note: 'A', octave: 1, holes: 'xxxooooo' },
  { note: 'A#', octave: 1, holes: 'xxoxxooo' },
  { note: 'B', octave: 1, holes: 'xxoooooo' },
  { note: 'B', octave: 1, holes: 'xoxxoooo', alternative: true },
  { note: 'C', octave: 2, holes: 'xoxooooo' },
  { note: 'C#', octave: 2, holes: 'oxxooooo' },
  { note: 'D', octave: 2, holes: 'ooxooooo' },
  { note: 'D', octave: 2, holes: 'oxxxxxxx', alternative: true },
  { note: 'D#', octave: 2, holes: 'ooxxxxxo' },
  { note: 'E', octave: 2, holes: '/xxxxxoo' },
  { note: 'F', octave: 2, holes: '/xxxxoxo' },
  { note: 'F#', octave: 2, holes: '/xxxoxoo' },
  { note: 'G', octave: 2, holes: '/xxxoooo' },
  { note: 'G#', octave: 2, holes: '/xxoxooo' },
  { note: 'A', octave: 2, holes: '/xxooooo' },
  { note: 'A#', octave: 2, holes: '/xxooxxo' },
  { note: 'B', octave: 2, holes: '/xxoxxoo' },
  { note: 'C', octave: 3, holes: '/xooxxoo' },
  { note: 'C#', octave: 3, holes: '/xoxxoxo', bellClosed: true },
  { note: 'D', octave: 3, holes: '/xoxxoxo' },
]

export const ALTO_BAROQUE: ChartRow[] = [
  { note: 'F', octave: 1, holes: 'xxxxxxxx' },
  { note: 'F#', octave: 1, holes: 'xxxxxxx/' },
  { note: 'G', octave: 1, holes: 'xxxxxxxo' },
  { note: 'G#', octave: 1, holes: 'xxxxxx/o' },
  { note: 'A', octave: 1, holes: 'xxxxxxoo' },
  { note: 'A#', octave: 1, holes: 'xxxxxoxx' },
  { note: 'B', octave: 1, holes: 'xxxxoxxo' },
  { note: 'C', octave: 1, holes: 'xxxxoooo' },
  { note: 'C#', octave: 1, holes: 'xxxoxx/o' },
  { note: 'D', octave: 1, holes: 'xxxooooo' },
  { note: 'D#', octave: 1, holes: 'xxoxxooo' },
  { note: 'E', octave: 1, holes: 'xxoooooo' },
  { note: 'E', octave: 1, holes: 'xoxxoooo', alternative: true },
  { note: 'F', octave: 2, holes: 'xoxooooo' },
  { note: 'F#', octave: 2, holes: 'oxxooooo' },
  { note: 'G', octave: 2, holes: 'ooxooooo' },
  { note: 'G', octave: 2, holes: 'oxxxxxxx', alternative: true },
  { note: 'G#', octave: 2, holes: 'ooxxxxxo' },
  { note: 'A', octave: 2, holes: '/xxxxxoo' },
  { note: 'A#', octave: 2, holes: '/xxxxoxo' },
  { note: 'B', octave: 2, holes: '/xxxoxoo' },
  { note: 'C', octave: 2, holes: '/xxxoooo' },
  { note: 'C#', octave: 2, holes: '/xxoxooo' },
  { note: 'D', octave: 2, holes: '/xxooooo' },
  { note: 'D#', octave: 2, holes: '/xxooxxo' },
  { note: 'E', octave: 2, holes: '/xxoxxoo' },
  { note: 'F', octave: 3, holes: '/xooxxoo' },
  { note: 'F#', octave: 3, holes: '/xoxxoxo', bellClosed: true },
  { note: 'G', octave: 3, holes: '/xoxxoxo' },
]

export const SOPRANO_GERMAN: ChartRow[] = [
  { note: 'C', octave: 1, holes: 'xxxxxxxx' },
  { note: 'C#', octave: 1, holes: 'xxxxxxx/' },
  { note: 'D', octave: 1, holes: 'xxxxxxxo' },
  { note: 'D#', octave: 1, holes: 'xxxxxx/o' },
  { note: 'E', octave: 1, holes: 'xxxxxxoo' },
  { note: 'F', octave: 1, holes: 'xxxxxooo' },
  { note: 'F#', octave: 1, holes: 'xxxxoxxx' },
  { note: 'G', octave: 1, holes: 'xxxxoooo' },
  { note: 'G#', octave: 1, holes: 'xxxoxxxo' },
  { note: 'A', octave: 1, holes: 'xxxooooo' },
  { note: 'A#', octave: 1, holes: 'xxoxxooo' },
  { note: 'B', octave: 1, holes: 'xxoooooo' },
  { note: 'C', octave: 2, holes: 'xoxooooo' },
  { note: 'C#', octave: 2, holes: 'oxxooooo' },
  { note: 'D', octave: 2, holes: 'ooxooooo' },
  { note: 'D#', octave: 2, holes: 'oxxxxxxo' },
  { note: 'E', octave: 2, holes: '/xxxxxoo' },
  { note: 'F', octave: 2, holes: '/xxxxooo' },
  { note: 'F#', octave: 2, holes: '/xxxoxox' },
  { note: 'G', octave: 2, holes: '/xxxoooo' },
  { note: 'G#', octave: 2, holes: '/xxooxxx' },
  { note: 'A', octave: 2, holes: '/xxooooo' },
  { note: 'A#', octave: 2, holes: '/xxoxx/o' },
  { note: 'B', octave: 2, holes: '/xxoxxoo' },
  { note: 'C', octave: 3, holes: '/xooxxoo' },
  { note: 'D', octave: 3, holes: '/xoxxoxo' },
]

export const ALTO_GERMAN: ChartRow[] = [
  { note: 'F', octave: 1, holes: 'xxxxxxxx' },
  { note: 'F#', octave: 1, holes: 'xxxxxxx/' },
  { note: 'G', octave: 1, holes: 'xxxxxxxo' },
  { note: 'G#', octave: 1, holes: 'xxxxxx/o' },
  { note: 'A', octave: 1, holes: 'xxxxxxoo' },
  { note: 'A#', octave: 1, holes: 'xxxxxooo' },
  { note: 'B', octave: 1, holes: 'xxxxoxxx' },
  { note: 'C', octave: 1, holes: 'xxxxoooo' },
  { note: 'C#', octave: 1, holes: 'xxxoxxxo' },
  { note: 'D', octave: 1, holes: 'xxxooooo' },
  { note: 'D#', octave: 1, holes: 'xxoxxooo' },
  { note: 'E', octave: 1, holes: 'xxoooooo' },
  { note: 'F', octave: 2, holes: 'xoxooooo' },
  { note: 'F#', octave: 2, holes: 'oxxooooo' },
  { note: 'G', octave: 2, holes: 'ooxooooo' },
  { note: 'G#', octave: 2, holes: 'oxxxxxxo' },
  { note: 'A', octave: 2, holes: '/xxxxxoo' },
  { note: 'A#', octave: 2, holes: '/xxxxooo' },
  { note: 'B', octave: 2, holes: '/xxxoxox' },
  { note: 'C', octave: 2, holes: '/xxxoooo' },
  { note: 'C#', octave: 2, holes: '/xxooxxx' },
  { note: 'D', octave: 2, holes: '/xxooooo' },
  { note: 'D#', octave: 2, holes: '/xxoxx/o' },
  { note: 'E', octave: 2, holes: '/xxoxxoo' },
  { note: 'F', octave: 3, holes: '/xooxxoo' },
  { note: 'G', octave: 3, holes: '/xoxxoxo' },
]
