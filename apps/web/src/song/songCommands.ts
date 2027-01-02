// Everything that can be done with an open song, for Find, with its
// keys.

import type { Song } from '@gakufu/song'
import { APP_PAGES } from '../more/appPages.ts'
import { CHOICES, chooseSetting } from '../settings.ts'
import type { RiffPlace } from './conversions.ts'
import type { Going } from './going.ts'
import {
  MAKE_SCORE,
  SHARE,
  SONG_COPIES,
  type SongAction,
} from './songActions.ts'
import { ASKED, inSemitones, TRANSPOSE, type Changed } from './songLine.ts'
import { SHAPE_NAMES } from './SongTools.tsx'
import { changeSize } from './wordSize.ts'

export type SongCommand = {
  title: string
  words?: string
  keys: string[]
  // What is typed before its answer, where it asks for one.
  typed?: string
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
  toggleFullScreen: () => void
  give: (action: SongAction) => void
  riffs: RiffPlace[]
  takeRiff: (riff: RiffPlace) => void
  duplicate: () => void
  openNeighbour: (direction: 1 | -1) => void
  showMore: (...way: string[]) => void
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
    ...ASKED.map(({ typed, title, words, ask, read }) => ({
      title,
      words,
      keys: [],
      typed,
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
      title: 'Full screen',
      words: 'read stand bars hide show',
      keys: ['r'],
      run: on.toggleFullScreen,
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
    ...[SHARE, ...SONG_COPIES, MAKE_SCORE].map((action) => ({
      title: action.title,
      words: action.words,
      keys: action.keys,
      run: () => on.give(action),
    })),
    ...on.riffs.map((riff) => ({
      title: `Score of the riff: ${riff.name}`,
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
      title: 'More',
      words: 'options title artist strum',
      keys: ['Ctrl+,'],
      run: () => on.showMore(),
    },
    ...APP_PAGES.map(({ title, words, way }) => ({
      title,
      ...(words && { words }),
      keys: [],
      run: () => on.showMore(...way),
    })),
    { title: 'Help', keys: ['?', 'F1'], run: on.openHelp },
  ]
}
