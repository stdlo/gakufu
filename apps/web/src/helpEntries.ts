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
  | 'circle'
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
      'Everything you have is here. Press a piece to open it.',
      '“New” starts a score, a song, or a list. “Import” opens a file, a PDF, or a tab.',
      'The button at the end of a row shares the piece, saves a copy, or deletes it.',
      'To delete many, choose “Select” there, tick them, then “Delete”.',
      '“Trash”, at the foot, keeps what you deleted for 14 days. “Put back” brings it back.',
      'The search finds a piece by its name, or its book’s.',
      'Your music lives in this browser, which may clear it. Sync, or “Save a copy”, to be safe.',
    ],
  },
  view: {
    title: 'Reading and playing',
    lines: [
      'Play starts at the note you picked. Press it again to pause.',
      '“Speed”, in Options, slows it down while you learn.',
      '“Repeat” plays what you selected round and round.',
      '“Full screen” shows the music alone. Tap the right side to turn the page, the left to go back.',
      'A tap in the middle brings the bars back.',
      '“Fingering” shows how to play the notes. “Piano” shows them on its keys.',
      'Nothing you press changes the music until you press “Edit”.',
    ],
    keys: [
      { does: 'Play, pause', runs: [['play']] },
      { does: 'Turn the page, and back', runs: [['turnOn'], ['turnBack']] },
      { does: 'Full screen', runs: [['read']] },
      { does: 'Round and round', runs: [['repeat']] },
      { does: 'Fingering, piano', runs: [['panel'], ['piano']] },
      { does: 'Edit', runs: [['edit']] },
      ANYTHING,
    ],
  },
  words: {
    title: 'Words and chord names',
    lines: [
      '“Words” puts words under the notes. Type a word, and a space goes to the next note.',
      'A hyphen splits a word over two notes: “hap-py”. _ holds a word for one more note, and * skips a note.',
      'Two words on one note? Put “Space” between them, or ~ in the text.',
      '“Words as text” opens all the words at once, with an empty line between verses.',
      '“Chord names” puts them over the notes. Type one, as G or Am7.',
      'A word on the wrong note? Press that note, and type it again.',
    ],
  },
  marks: {
    title: 'Marks',
    lines: [
      '“Marks” has the signs that go on notes: short, loud, soft, slurs, trills, and more.',
      'Select the notes, then press a picture. Press it again to take the mark off.',
      'Not sure what a sign is called? Type what it does in the box at the top.',
      'Most marks are heard when you play. A few are only drawn, such as a breath mark.',
      'Finger numbers go on with “Fingers”: press a number for each note.',
    ],
  },
  measures: {
    title: 'Measures and repeats',
    lines: [
      '“Measures” selects whole measures. Copy them, delete them, or put repeat signs round them.',
      '“Measure” has the rest: a new measure, a key, a time signature, a tempo, endings, and jumps.',
      'A key or a time signature holds from the measure you are in, until the next one.',
      'Play follows repeats, endings, D.C., D.S., and codas.',
    ],
    keys: [
      {
        does: 'From measure to measure',
        runs: [['previousMeasure'], ['nextMeasure']],
      },
      { does: 'Select more', runs: [['select']] },
      { does: 'Both staves, or one', runs: [['staves']] },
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
      '“Import”, in the library, has “Choose files” for a file you have: MusicXML, MuseScore, MIDI, or Gakufu’s own.',
      'A file of words with chords over them comes in as a song.',
      '“Paste a tab” makes a guitar score of a tab, and a song of words with chords.',
      'A tab says no rhythm, so the lengths of its notes are a guess for you to mend.',
      'What may have come in wrong is under “Issues”, each with a way to fix it.',
      'To send music out: “Share a link”, “Save a copy”, or an export, in Options.',
    ],
  },
  pdf: {
    title: 'Reading a PDF',
    lines: [
      '“Import” takes a PDF of sheet music, or photos of its pages.',
      '“Read the notes” turns it into notes to change and play.',
      '“Keep the pages” keeps it as printed, to read and write on.',
      'It is all done on your device. Nothing is sent anywhere.',
      'The first time, about 200 MB is fetched, so use Wi-Fi.',
      'Reading makes mistakes. “Issues” lists where to look, beside the page.',
      'Words are read from a PDF that a music program made, not from a scan.',
      'For a scan’s words there is a script for your own computer, in the library.',
    ],
  },
  pages: {
    title: 'Books of pages',
    lines: [
      'A book kept as pages looks just as it was printed.',
      'Tap the right side to turn the page, the left to go back. Two fingers make it larger.',
      'An Apple Pencil writes on a page at once. “Write” lets a finger or the mouse.',
      '“Eraser” rubs out whole lines. The page under them is never changed.',
      'A book of many pieces opens cut into them. Tick the ones to keep.',
      'Press between two lines to cut there. “Join” takes a cut away.',
      '“Read into notes”, in Options, makes a score of a piece.',
    ],
  },
  song: {
    title: 'Songs',
    lines: [
      'A song is words with chords over them.',
      'Play strums the chords. “Scroll” moves the sheet by itself while you play.',
      'Press a chord to hear it and see how it is held. Type another name there to change it.',
      'The key, over the sheet, moves the whole song higher or lower.',
      '“Edit” opens the words and chords as text. A name in brackets, as [Chorus], starts a part.',
      'The capo, the tempo, and strum patterns are in Options, under “This song”.',
      '“Make sheet music”, there too, makes a score with room for the melody.',
    ],
  },
  lists: {
    title: 'Lists',
    lines: [
      'A list is pieces to play in order: for a lesson, or a setlist.',
      '“New”, then “List”, makes one. Add pieces, and drag them into order.',
      'A list opens at its first piece. The bar under it goes to the next.',
      'Turning past the end of a piece opens the next one too.',
      'The arrow at the top left goes back to the list.',
      'Taking a piece off a list deletes nothing.',
    ],
  },
  place: {
    title: 'Syncing',
    lines: [
      'Syncing keeps your music on all your devices.',
      '“Turn on syncing”, in Options, asks for an invite code. Whoever runs the server gives one.',
      'Then it shows 24 words. Write them down and keep them safe: they are the only way back in.',
      'To add a device: “Add a device” on one that syncs, then “Scan a code” on the new one.',
      'Show the code to nobody.',
      'A ✓ on a row means it is synced.',
      'Changed a piece on two devices at once? Both are kept. Delete the one you don’t want.',
      'Nobody else can read your music, not even the server.',
    ],
  },
  sounds: {
    title: 'Sounds',
    lines: [
      'Each instrument has sounds to choose from, in Options under “Sound”.',
      'A sound with a size is a real recording. It is fetched once, then kept.',
      '“Made here” needs nothing fetched.',
      '“Import a sound” reads a soundfont you have, an .sf2 or an .sf3.',
      'No sound? Press Play again. A call or another app may be holding it.',
      'Still none? Copy what is under here, and send it to whoever looks after Gakufu.',
    ],
  },
  tools: {
    title: 'Tools',
    lines: [
      '“Tools” has all four.',
      'Tuner: press “Start” and play one string. It says to tighten or loosen it.',
      '“Any note” names what it hears, for a voice or a recorder.',
      'Metronome: set the beats a minute, or press “Tap” in time.',
      'Chords: type a chord’s name to see how a guitar and a piano play it.',
      'Record: press “Record” and play one tune, near the microphone, in a quiet room.',
      'Then mend the notes it heard: drag one up, down, or along.',
      'Set the beat, choose the key, and it is a score.',
      'What is heard stays on this device.',
    ],
  },
  normal: {
    title: 'Editing',
    lines: [
      'Press a note to select it, then change it: its pitch, its length, a sharp, a mark.',
      '“Notes” writes new ones. “Edit” again ends editing, and so does Esc.',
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
      'Press a letter, click on the staff, or play the piano’s keys. Each writes a note of the length that is lit.',
      'Click a note to select it. Drag it, or press ↑ or ↓, to change it. Esc stops writing.',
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
    lines: [
      'Press a number. It goes on the note, and the next note is ready.',
      'A finger that is right already can stay: go past it. Esc stops.',
    ],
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
    lines: [
      'Type a word. A space goes to the next note, and a hyphen splits a word over two.',
      'All the keys type here, so Help is on its button.',
    ],
    keys: [
      { does: 'The next note', runs: [['wordOn']] },
      { does: 'Split a word', runs: [['carryOn']] },
      { does: 'Two words on a note', runs: [['wordSpace']] },
      {
        does: 'Next verse, and back',
        runs: [['nextVerse'], ['previousVerse']],
      },
      { does: 'All the words as text', runs: [['wordsAsText']] },
      STOP,
    ],
  },
  chords: {
    title: 'Chord names',
    lines: [
      'Type a chord’s name, as G or Am7. It stands over the note.',
      'All the keys type here, so Help is on its button.',
    ],
    keys: [
      { does: 'The next note', runs: [['symbolOn']] },
      { does: 'The note before', runs: [['textBack']] },
      STOP,
    ],
  },
  touch: {
    title: 'By touch',
    lines: [
      'Tap a note. “From here” plays from it, and “Change” opens what changes it.',
      '“Copy” keeps what you tapped. Tap where it goes, then “Paste”.',
      'Two fingers tapped undo, and three redo. “Done” ends.',
    ],
  },
  circle: {
    title: 'By touch',
    lines: [
      'Hold a note, and a circle opens round your finger. Slide to a choice and let go.',
      'While you change a score, a tap opens it too. Two fingers tapped undo, and three redo.',
      '“Copy” keeps what you tapped. Tap where it goes, then “Paste”.',
    ],
  },
  hands: {
    title: 'Fingering',
    lines: [
      'It shows how to play the notes you are on, or the ones that sound.',
      'Drag it by its title. The dots there dock it, and add another instrument.',
    ],
  },
  piano: {
    title: 'Piano',
    lines: [
      'While you read, a key sounds. While you edit, it writes its note.',
      '“Musical typing”, under the dots on its title, makes the computer’s keys the piano’s.',
    ],
  },
  playIn: {
    title: 'Playing in',
    lines: [
      'Play, and what you play goes in from the measure you are in.',
      'Mend the notes over their sound. Nothing is in the score until “Put in score”.',
    ],
  },
  issues: {
    title: 'Issues',
    lines: [
      'What may be wrong, in the order of the music. Press a line to go there.',
      'Its buttons fix it. “Fine as written” takes it off the list.',
    ],
    keys: [
      {
        does: 'Next, and the one before',
        runs: [['nextIssue'], ['previousIssue']],
      },
      { does: 'Show or hide the list', runs: [['issues']] },
    ],
  },
  comparing: {
    title: 'Comparing with the page',
    lines: [
      'One measure at a time, on its page and in the score.',
      '“Same as page” ticks it and goes on. Mend a wrong note first.',
    ],
  },
  find: {
    title: 'Find',
    lines: [
      'Type what you want: a mark, “key G”, “tempo 90”. It says what Enter will do.',
      'Tab finishes a word, and the arrows choose. Esc closes it.',
    ],
  },
}
