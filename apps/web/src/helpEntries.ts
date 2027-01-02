// What Help says. Each entry is what a person does, in a few short lines, and
// never how the app does it: the README has that. The keys of an entry are
// named by their commands, so that Help reads them from the table of commands
// and cannot say a key that does something else.

import {
  FRETTING_FINGERS,
  KEYBOARD_FINGERS,
  PLUCKING_FINGERS,
  STEPS,
} from '@gakufu/core'
import type { ModeName } from './editor.ts'

// The entries that stand in Help's list, in its order.
export const TOPIC_NAMES = [
  'library',
  'view',
  'words',
  'marks',
  'measures',
  'files',
  'pdf',
  'pages',
  'song',
  'lists',
  'place',
  'sounds',
  'tools',
] as const

export type Topic = (typeof TOPIC_NAMES)[number]

// What has an entry of its own that is in no list: it is shown to whoever asks
// from there. A mode of the list has the list's entry.
type Place =
  | Exclude<ModeName, Topic>
  | 'touch'
  | 'hands'
  | 'piano'
  | 'playIn'
  | 'issues'
  | 'comparing'
  | 'find'

// What a thing on the screen names with `data-help` for Help to open at.
export type HelpEntry = Topic | Place

// Keys that do one thing: what they do, and the commands whose keys they are,
// by their ids. Commands in one run are told together, as “A to G”.
export type KeyRow = { does: string; runs: string[][] }

type Entry = { title: string; lines: string[]; keys?: KeyRow[] }

const LENGTHS = ['16th', 'eighth', 'quarter', 'half', 'whole'].map(
  (length) => `length-${length}`,
)
const LETTERS = STEPS.map((step) => `note-${step}`).toSorted()

const UNDO: KeyRow = { does: 'Undo, redo', runs: [['undo'], ['redo']] }
const LENGTH: KeyRow = {
  does: 'Its length, and a dot',
  runs: [LENGTHS, ['dot']],
}
const ACCIDENTAL: KeyRow = {
  does: 'Sharp, flat',
  runs: [['sharpen'], ['flatten']],
}
const ANYTHING: KeyRow = { does: 'Find anything else', runs: [['find']] }
const STOP: KeyRow = { does: 'Keep it, and stop', runs: [['keepText']] }

export const ENTRIES: Record<HelpEntry, Entry> = {
  library: {
    title: 'The library',
    lines: [
      'Everything you have is here.',
      '“New” starts a score, a song, or a list. “Import” opens a file, a PDF, or a tab.',
      '••• on a row shares the piece, saves a copy, turns it into something else, or deletes it.',
      '“Trash”, at the foot, keeps what you deleted for 14 days.',
      'Your music lives in this browser, which may clear it. Sync, or save a copy, to be safe.',
    ],
  },
  view: {
    title: 'Reading and playing',
    lines: [
      'Play starts at the note you picked.',
      'Nothing changes the music until you press “Write” or “Change”, or hold a note.',
      '“Repeat” plays what you selected round and round.',
      '“Full screen” shows the music alone. Tap the right side to turn the page, the left to go back.',
      '•••, at the top right, has the key, the speed, the sound, and “Find anything”.',
    ],
    keys: [
      { does: 'Play, pause', runs: [['play']] },
      { does: 'Turn the page, and back', runs: [['turnOn'], ['turnBack']] },
      { does: 'Full screen', runs: [['read']] },
      { does: 'Round and round', runs: [['repeat']] },
      { does: 'Fingering, piano', runs: [['panel'], ['piano']] },
      { does: 'Write, or change', runs: [['edit']] },
      ANYTHING,
    ],
  },
  words: {
    title: 'Words and chord names',
    lines: [
      '“Words” puts words under the notes. A space goes to the next note.',
      'A hyphen splits a word: “hap-py”. _ holds it for one more note, and * skips a note.',
      '“Space” puts two words on one note.',
      '“Chords” puts chord names over the notes, as G or Am7.',
    ],
  },
  marks: {
    title: 'Marks',
    lines: [
      'Select the notes, then press a picture. Press it again to take it off.',
      'Not sure what a sign is called? Type what it does.',
    ],
  },
  measures: {
    title: 'Measures and repeats',
    lines: [
      '“Whole measure” selects one. Its ••• has a new one after it, a key, a tempo, endings, and jumps.',
      'A key or a time signature holds until the next one.',
    ],
    keys: [
      {
        does: 'From measure to measure',
        runs: [['previousMeasure'], ['nextMeasure']],
      },
      { does: 'Select more', runs: [['select']] },
      { does: 'Both hands, or one', runs: [['staves']] },
      { does: 'Repeat signs', runs: [['repeats']] },
      {
        does: 'First, second ending',
        runs: [['firstEnding'], ['secondEnding']],
      },
      { does: 'Copy, paste', runs: [['copy'], ['paste']] },
      UNDO,
      ANYTHING,
    ],
  },
  files: {
    title: 'Import',
    lines: [
      '“Choose files” takes MusicXML, MuseScore, MIDI, PDF, and Gakufu’s own files.',
      'A tab says no rhythm, so its lengths are a guess.',
      'What may have come in wrong is under “Issues”.',
    ],
  },
  pdf: {
    title: 'Reading a PDF',
    lines: [
      '“Read the notes” makes notes to change and play. “Keep the pages” keeps it as printed.',
      'Nothing leaves your device. The first time, about 200 MB is fetched, so use Wi-Fi.',
      'Reading makes mistakes. “Issues” goes through them.',
      'A scan’s words are not read.',
    ],
  },
  pages: {
    title: 'Books of pages',
    lines: [
      'Tap the right side to turn the page, the left to go back. Two fingers make it larger.',
      'An Apple Pencil writes at once. “Write” lets a finger or the mouse. “Eraser” rubs out whole lines.',
      'A book of many pieces opens cut into them. Press between two lines to cut there. “Join” takes a cut away.',
      '“Turn into”, under •••, makes a score.',
    ],
  },
  song: {
    title: 'Songs',
    lines: [
      'Play strums the chords. “Scroll” moves the sheet by itself.',
      'Hold a chord, or right-click it, to move, name, or delete it.',
      '“Write” opens the song as text. A name in brackets, as [Chorus], starts a part.',
      'The key, the capo, and strumming are under •••.',
    ],
  },
  lists: {
    title: 'Lists',
    lines: [
      'A list is pieces to play in order, as a setlist. “New”, then “List”, makes one.',
      '“Add” adds pieces; drag them into order.',
      'Turning past the end of a piece opens the next.',
      'Taking one off deletes nothing.',
    ],
  },
  place: {
    title: 'Syncing',
    lines: [
      'Syncing keeps your music on all your devices. Whoever runs the server gives you an invite code.',
      'Write down the 24 words, and keep them safe: they are the only way back in.',
      'To add a device, press “Add a device” on one that syncs, and scan its code. Show it to nobody.',
      'Changed a piece on two devices at once? Both are kept.',
      'Nobody else can read your music, not even the server.',
    ],
  },
  sounds: {
    title: 'Sounds',
    lines: [
      'They are under •••. One with a size is a real recording, fetched once.',
      '“Import a sound” reads a soundfont.',
      'No sound? Press Play again. A call or another app may be holding it.',
      'Still none? Copy what is under here, and send it to whoever looks after Gakufu.',
    ],
  },
  tools: {
    title: 'Tools',
    lines: [
      'Tuner: play one string. It says to tighten or loosen it.',
      'Metronome: set the beats a minute, or press “Tap” in time.',
      'Chords: type a chord’s name to see how to play it.',
      'Record: play one tune, near the microphone, and make a score of it.',
      'What is heard stays on this device.',
    ],
  },
  normal: {
    title: 'Editing',
    lines: [
      'Press a note, then change it: higher, lower, its length, a mark. ••• has everything else.',
      '“Notes” writes new ones. Esc ends editing.',
    ],
    keys: [
      { does: 'From note to note', runs: [['previous'], ['next']] },
      { does: 'Higher, lower', runs: [['up'], ['down']] },
      LENGTH,
      ACCIDENTAL,
      { does: 'Delete', runs: [['delete']] },
      { does: 'Write notes', runs: [['notes']] },
      UNDO,
      ANYTHING,
    ],
  },
  notes: {
    title: 'Writing notes',
    lines: [
      'Press a letter, click on the staff, or play the piano’s keys.',
      'Click a note to change it. Esc stops writing.',
    ],
    keys: [
      { does: 'A note', runs: [LETTERS] },
      { does: 'A rest', runs: [['rest']] },
      LENGTH,
      ACCIDENTAL,
      { does: 'A chord: the next notes stack', runs: [['stacking']] },
      { does: 'Tie, slur', runs: [['tie'], ['slur']] },
      UNDO,
      ANYTHING,
    ],
  },
  fingers: {
    title: 'Fingers',
    lines: ['Press a number. It goes on the note, and the next one is ready.'],
    keys: [
      {
        does: 'A finger',
        runs: [KEYBOARD_FINGERS.map((finger) => `finger-${finger}`)],
      },
      {
        does: 'A fretting finger',
        runs: [FRETTING_FINGERS.map((finger) => `fret-${finger}`)],
      },
      {
        does: 'A plucking finger',
        runs: [PLUCKING_FINGERS.map((pluck) => `pluck-${pluck}`)],
      },
      { does: 'The other side of the note', runs: [['otherSide']] },
      { does: 'No finger here', runs: [['noFinger']] },
      { does: 'Take them off', runs: [['removeFingers']] },
      { does: 'From note to note', runs: [['previous'], ['next']] },
      UNDO,
      ANYTHING,
    ],
  },
  lyrics: {
    title: 'Words',
    lines: ['Type a word.'],
    keys: [
      { does: 'The next note', runs: [['wordOn']] },
      { does: 'Split a word', runs: [['carryOn']] },
      { does: 'Two words on a note', runs: [['wordSpace']] },
      {
        does: 'Next verse, and back',
        runs: [['nextVerse'], ['previousVerse']],
      },
      { does: 'Paste a verse', runs: [['wordsAsText']] },
      STOP,
    ],
  },
  chords: {
    title: 'Chords',
    lines: ['Type a chord’s name, as G or Am7.'],
    keys: [
      { does: 'The next note', runs: [['symbolOn']] },
      { does: 'The note before', runs: [['textBack']] },
      STOP,
    ],
  },
  touch: {
    title: 'By touch',
    lines: [
      'Hold a note, or tap it and then “Change”: a circle opens with what you can do.',
      '••• in it has everything else. Its middle takes the whole measure.',
      '“Done” ends. Two fingers tapped undo, and three redo.',
    ],
  },
  hands: {
    title: 'Fingering',
    lines: [
      'It shows how to play the notes you are on, or the ones that sound. Its dots dock it.',
    ],
  },
  piano: {
    title: 'Piano',
    lines: [
      'While you read, a key sounds. While you edit, it writes its note.',
      '“Musical typing”, under its dots, makes the computer’s keys the piano’s.',
    ],
  },
  playIn: {
    title: 'Playing in',
    lines: [
      'What you play goes in from the measure you are in.',
      'Nothing is in the score until “Put in score”.',
    ],
  },
  issues: {
    title: 'Issues',
    lines: [
      'What may be wrong, over the line it was read from. Press the line for the whole page.',
      'Fix it, or press “It’s right”. “Next” goes on.',
    ],
    keys: [
      {
        does: 'Next, and the one before',
        runs: [['nextIssue'], ['previousIssue']],
      },
      { does: 'Show or hide them', runs: [['issues']] },
    ],
  },
  comparing: {
    title: 'Comparing with the page',
    lines: [
      'One measure at a time. “It’s right” ticks it and goes on. Mend a wrong note first.',
    ],
  },
  find: {
    title: 'Find',
    lines: [
      'Type what you want: a mark, “key G”, “tempo 90”. It says what Enter will do.',
    ],
  },
}
