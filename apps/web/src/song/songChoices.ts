import type { Placed } from '../circle/useFinger.ts'
import type { Picked } from './usePicking.ts'

// A choice for a chord or a line of a song, and what it does.
export type SongChoice = Placed & {
  // Whether it leaves the song as it is.
  isForReading?: true
  run: (button?: HTMLElement) => void
}

// What can be done with a chord or a line, as one table for the circle and for the
// menu of a right click. What a note and a measure of a score have too stands in
// the same place.
export function songChoices(
  { chord }: Picked,
  on: {
    // Makes the chord another, so many semitones higher.
    move: (semitones: number) => void
    // Shows the shape of the chord, with the box for another name.
    showChord: () => void
    // Opens the text at the line, or at a new one before or after it.
    write: (where: 'here' | 'before' | 'after') => void
    remove: () => void
    // Opens what there is for the whole song, from the button that was pressed.
    openMore: (button?: HTMLElement) => void
  },
): SongChoice[] {
  const ofAny: SongChoice[] = [
    {
      way: 'sw',
      word: 'Delete',
      sign: { icon: 'trash' },
      takesAway: 'Deleted',
      isApart: true,
      run: on.remove,
    },
    {
      way: 'se',
      word: 'More',
      sign: { symbol: '•••' },
      isApart: true,
      isForReading: true,
      run: on.openMore,
    },
  ]
  if (chord !== undefined) {
    return [
      {
        way: 'n',
        word: 'Higher',
        sign: { icon: 'up' },
        isRepeated: true,
        run: () => on.move(1),
      },
      {
        way: 's',
        word: 'Lower',
        sign: { icon: 'down' },
        isRepeated: true,
        run: () => on.move(-1),
      },
      {
        way: 'e',
        word: 'Shape',
        sign: { icon: 'chord' },
        isForReading: true,
        run: on.showChord,
      },
      ...ofAny,
    ]
  }
  return [
    {
      way: 'n',
      word: 'Write here',
      sign: { icon: 'pencil' },
      run: () => on.write('here'),
    },
    {
      way: 'w',
      word: 'Add before',
      sign: { icon: 'addBefore' },
      run: () => on.write('before'),
    },
    {
      way: 'e',
      word: 'Add after',
      sign: { icon: 'addAfter' },
      run: () => on.write('after'),
    },
    ...ofAny,
  ]
}
