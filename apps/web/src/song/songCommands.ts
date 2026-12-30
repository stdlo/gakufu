// Everything that can be done with an open song, for the command list, with its
// keys.

import type { Song } from '@gakufu/song'
import { CHOICES, chooseSetting } from '../settings.ts'
import type { RiffPlace } from './conversions.ts'
import type { Going } from './going.ts'
import { SONG_ACTIONS, type SongAction } from './songActions.ts'
import { ASKED, inSemitones, TRANSPOSE, type Changed } from './songLine.ts'
import { SHAPE_NAMES } from './SongTools.tsx'
import { changeSize } from './wordSize.ts'

export type SongCommand = {
  title: string
  words?: string
  keys: string[]
  ask?: string
  run: (answer: string) => void
}

export function songCommands(on: {
  song: Song
  // Whether it is from a link and not kept: only how it is read then changes.
  isLinked: boolean
  songSize: string
  change: (how: (song: Song) => Changed) => void
  undo: () => void
  redo: () => void
  toggleText: () => void
  does: Going['does']
  togglePlaying: () => void
  toggleScrolling: () => void
  // Says why nothing was done.
  refuse: (why: string) => void
  read: () => void
  give: (action: SongAction) => void
  riffs: RiffPlace[]
  takeRiff: (riff: RiffPlace) => void
  duplicate: () => void
  openNeighbour: (direction: 1 | -1) => void
  openLine: () => void
  showSong: () => void
  showOptions: () => void
  openHelp: () => void
}): SongCommand[] {
  const { song } = on
  const move = (semitones: number): SongCommand => ({
    title: `Transpose ${inSemitones(semitones)}`,
    words: 'key half step',
    keys: [],
    run: () => {
      const { change } = TRANSPOSE.read(String(semitones), song)
      if (change) on.change(change)
    },
  })
  const changing: SongCommand[] = [
    {
      title: 'Edit the text',
      words: 'words lyrics chords riffs type',
      keys: ['e'],
      run: on.toggleText,
    },
    { title: 'Duplicate', words: 'copy', keys: [], run: on.duplicate },
  ]
  return [
    {
      title: on.does === 'playing' ? 'Pause' : 'Play',
      words: 'strum sound listen hear stop',
      keys: [' '],
      run: on.togglePlaying,
    },
    {
      title: on.does === 'scrolling' ? 'Stop scrolling' : 'Scroll by itself',
      words: 'autoscroll teleprompter move page',
      keys: ['s'],
      run: on.toggleScrolling,
    },
    { title: 'Undo', keys: ['u', 'Ctrl+z'], run: on.undo },
    { title: 'Redo', keys: ['Shift+U', 'Ctrl+Shift+z'], run: on.redo },
    move(1),
    move(-1),
    ...ASKED.map(({ title, words, ask, read }) => ({
      title,
      words,
      keys: [],
      ask,
      run: (answer: string) => {
        const { says, change } = read(answer, song)
        if (change) on.change(change)
        else on.refuse(says)
      },
    })),
    {
      title: 'Larger words',
      words: 'size zoom font bigger',
      keys: [],
      run: () => changeSize(on.songSize, 1),
    },
    {
      title: 'Smaller words',
      words: 'size zoom font',
      keys: [],
      run: () => changeSize(on.songSize, -1),
    },
    ...CHOICES.songShapes.map((shapes) => ({
      title: `Chord shapes: ${SHAPE_NAMES[shapes].toLowerCase()}`,
      words: 'diagrams fingering',
      keys: [],
      run: () => chooseSetting('songShapes', shapes),
    })),
    ...(on.isLinked ? [] : changing),
    {
      title: 'Read',
      words: 'full screen stand bars hide show',
      keys: ['r'],
      run: on.read,
    },
    {
      title: 'Next score of the list',
      words: 'song',
      keys: ['Shift+PageDown'],
      run: () => on.openNeighbour(1),
    },
    {
      title: 'Previous score of the list',
      words: 'song',
      keys: ['Shift+PageUp'],
      run: () => on.openNeighbour(-1),
    },
    ...SONG_ACTIONS.map((action) => ({
      title: action.label,
      words: action.words,
      keys: action.keys,
      run: () => on.give(action),
    })),
    ...on.riffs.map((riff) => ({
      title: `Make a score of the riff: ${riff.name}`,
      words: 'tab guitar convert',
      keys: [],
      run: () => on.takeRiff(riff),
    })),
    ...CHOICES.songColumns.map((columns) => ({
      title: columns === '1' ? 'One column on paper' : 'Two columns on paper',
      words: 'print pdf',
      keys: [],
      run: () => chooseSetting('songColumns', columns),
    })),
    {
      title: 'Type a command',
      words: 'line',
      keys: [':'],
      run: on.openLine,
    },
    {
      title: 'This song',
      words: 'title artist strum',
      keys: [],
      run: on.showSong,
    },
    { title: 'Options', words: 'look dark', keys: [], run: on.showOptions },
    { title: 'Help', keys: ['?', 'F1'], run: on.openHelp },
  ]
}
