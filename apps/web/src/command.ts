// What a command is: one thing the editor can do, with its name, its keys,
// and the modes it is offered in.

import type { Instrument, Sound } from '@gakufu/core'
import type { Editor, EditingMode, ModeName } from './editor.ts'
import type { Picture } from './pictures.ts'

// What a command can do besides change the editor.
export type Shell = {
  togglePlayback: () => void
  // Plays from what is selected, wherever the playing was.
  playFromHere: () => void
  // Plays what is selected round and round, or ends that.
  toggleRepeating: () => void
  // Fetches what the sound that was just chosen is played from.
  fetchSound: (sound: Sound) => void
  // Asks for a soundfont's file, to import a sound from.
  importSound: () => void
  // Opens the line that everything is found on.
  openFind: () => void
  toggleSidePanel: () => void
  // Shows the piano's window, or hides it.
  togglePiano: () => void
  showPiano: () => void
  // Plays the chord that is selected, as it now is.
  hearSelected: () => void
  // Opens the look-up of a chord by its name.
  openLookUp: () => void
  openOptions: () => void
  openPlayIn: () => void
  print: () => void
  // Shows or hides the list of issues.
  toggleIssues: () => void
  toggleSource: () => void
  // Shows the original pages, where the score has them.
  showSource: () => void
  detachSource: () => void
  exportMusicXml: () => void
  exportMidi: () => void
  shareLink: () => void
  saveCopy: () => void
  // Changes the instrument of the part at the selection, or asks what of the
  // part to take for it into a new score.
  changeInstrument: (instrument: Instrument) => void
  takePart: () => void
  duplicate: () => void
  makeSong: () => void
  closeScore: () => void
  // Turns the page a screenful on or back, and in a list goes on to the
  // next score from the end of one, or back from its start.
  turnPage: (direction: 1 | -1) => void
  // Opens the next score of the list the open one is read in, or the one
  // before.
  openNeighbour: (direction: 1 | -1) => void
  // Takes the bars away, or brings them back.
  toggleFullScreen: () => void
  // Brings the bars back, or where they are there goes back to the list.
  stepOut: () => void
  openHelp: () => void
}

// What a command is for, which is the heading a menu has it under.
export type Kind =
  | 'modes'
  | 'moving'
  | 'notes'
  | 'lengths'
  | 'rests'
  | 'chords'
  | 'lyrics'
  | 'fingers'
  | 'marks'
  | 'measures'
  | 'repeats'
  | 'signature'
  | 'playing'
  | 'files'
  | 'score'
  | 'app'

// Where a command's button stands: in a bar, in what a button of a bar opens,
// or on the piano's window. `more` is the menu called Note: what has a `group`
// there is one of its pictures, and the rest is listed under them by its plain
// name, while the mode offers it.
export type Place =
  | 'top'
  | 'piano'
  | 'edit'
  | 'more'
  | 'measure'
  | 'score'
  | 'marks'
  | 'transpose'
  | 'compare'

// What a command stands with in a menu of pictures. `menus.ts` says which
// menu each is in, in what order, and what it is called there.
export type Group =
  | 'played'
  | 'loud'
  | 'joined'
  | 'ornaments'
  | 'fingers'
  | 'octaves'
  | 'words'
  | 'guitar'
  | 'measures'
  | 'signature'
  | 'instrument'
  | 'speed'
  | 'repeats'
  | 'jumps'
  | 'more'

// One of the common answers to a command that asks.
export type Answer = {
  answer: string
  // What it does, in a word or two.
  name: string
  picture?: Picture
  // What else it is called.
  words?: string
  // What it means, for one that is a word of another language.
  meaning?: string
}

// The modes that a finger writes in with the keyboard. Notes and measures that are
// written already are changed by the circle, which `circles.ts` has the choices of.
export type KeyboardMode = Exclude<EditingMode['name'], 'normal' | 'measures'>

// Where a finger has a button besides on the keyboard: on a bar over the page or under
// it, in “This score” or at the foot of Options, or in “More”: first there, among
// what is added to the music, among what changes it, or among what is done with
// the whole score. What has no place is found by the search there.
export type TouchPlace =
  | 'bar'
  | 'score'
  | 'options'
  | 'first'
  | 'putOn'
  | 'around'
  | 'whole'

export type Command = {
  // A name to find the command by: the toolbar's, and Help's for its key.
  id?: string
  // The modes the command is offered in: every one, or its own, which it
  // names. With none, every mode but View. A mode's own command has its
  // key there before a command of every mode does, so a mode changes only
  // the keys it names. A command that changes the notes that are written
  // names its modes, so its key does nothing in one for something else.
  in?: 'any' | ModeName | ModeName[]
  // The one mode that has its key and its button, where the command is offered
  // in others as well: those have it in a menu alone, and their own command at
  // its key.
  toolIn?: ModeName
  // The instruments whose staff the command is for, when it is not for
  // every one: a piano's fingers are not a guitar's.
  on?: Instrument | Instrument[]
  // It is offered only while Options has the keys that go from staff to
  // staff go through a chord's notes first.
  chordKeys?: 'staff'
  // It is offered only while Options has the browser's key to load the page
  // again redo.
  redoKey?: 'reload'
  // Its key is typed as text in a lyric of several words. Its button does there
  // what it does elsewhere.
  isForOneWord?: boolean
  // It is offered only while reading, where the keys a page-turning pedal
  // sends turn the page.
  reading?: true
  // It is offered only while the score is compared with its original page, or
  // only while it is not and can be. Any other score has no sign of it.
  comparing?: 'on' | 'off'
  // It is offered only in musical typing, where the letters are notes and no
  // other command has one.
  typing?: true
  // Why it does nothing now, though the mode offers it, where that is known
  // before it is pressed. Its button is dimmed and says so.
  idle?: (editor: Editor) => string | undefined
  title: string
  kind: Kind
  // Where its button stands. Moving and selecting have none, since a
  // pointer does them on the page, and neither has a key of a text box.
  button?: Place
  // What it stands with in a menu of pictures. It has its picture and its name
  // there, whether or not it has a button on a bar as well.
  group?: Group
  // It is wanted less often than the others of its group, which has it folded
  // away.
  isRare?: true
  // What it puts on the page.
  picture?: Picture
  // The tabs of the keyboard a finger has its button with, each by its mode.
  keyboard?: KeyboardMode[]
  // Where else a finger has its button. One in “More” is there wherever the
  // keyboard or the circle has none for it. One with neither is in the menu that
  // `button` names, or else is found by the search there.
  touch?: TouchPlace
  // The command whose button does the same for a pointer, when this one
  // has no button of its own.
  via?: string
  // What is said beside its title in Find: of a sound, how much
  // choosing it fetches.
  detail?: () => string
  // A word or two for it on a button, where its title is too long for one.
  name?: string
  // What the button a finger has for it says, where that is another word.
  byTouch?: string
  // The word it is best known by where its title is another, for which it is
  // found before what has that word in its title.
  knownAs?: string
  // What it was called before, which it is still found and typed by.
  formerly?: string[]
  // What a newcomer may call it that its title does not, for Find.
  words?: string
  // The choice it is one answer of, as 'Key from here': the answers are
  // shown as one list to choose from.
  oneOf?: string
  // Whether what is selected has it already: the mark, or of a choice this
  // answer. A press then takes a mark off.
  isInForce?: (editor: Editor) => boolean
  // The key every application has for it, which is answered on every
  // screen and wherever the keys are going (`appKeys.ts`).
  appKey?: string
  // The key that runs it, as `keyOf` writes keys: 'Ctrl+Shift+Z'.
  key?: string
  // A second key for it, nearer the hand than the first.
  alsoKey?: string
  // The key runs it once however long it is held down, so that what takes
  // something away takes only what was selected.
  once?: true
  // What the key hints say of it, after its key. Commands that follow
  // one another with the same words share them, as 'A to G a note'.
  hint?: string
  // What the lyric or chord box does at the key. The box has the text, so
  // `TextEntry` does it.
  box?: BoxAction
  // What is typed on the line that `:` opens to run it, without the dots it
  // may have: 'staccato', 'mf', 'ds al coda'. With none it is run by its title.
  // A command that asks has its answer typed after it.
  typed?: string
  // The question to ask before running, when the command needs a value.
  ask?: string
  // Whether the answer may run over several lines, and its field has them.
  isLong?: true
  // The answer that is in force where the selection is, for the field that
  // asks, or nothing where none is.
  answered?: (editor: Editor) => string
  // The common answers, to choose from.
  answers?: (editor: Editor) => Answer[]
  // What the command does when it is answered with nothing.
  unanswered?: string
  edit?: (editor: Editor, answer: string) => Editor
  act?: (shell: Shell) => void
}

// What a lyric or chord box does with its text at a key: keeps it and
// goes to the next note or the one before, carries a word on with a
// hyphen, puts a space in the text, goes back from an empty box, changes
// verse, moves the verse's words from its note one note later or earlier,
// opens the verses as text, keeps it and leaves, or only keeps it, as before
// a copy is saved.
export type BoxAction =
  | 'next'
  | 'previous'
  | 'hyphen'
  | 'space'
  | 'back'
  | 'verseDown'
  | 'verseUp'
  | 'later'
  | 'earlier'
  | 'asText'
  | 'keep'
  | 'save'

// The modes in which the notes that are written are changed or taken away.
export const NOTE_CHANGING: ModeName[] = ['normal', 'notes', 'measures']

// The modes whose text box has the keyboard.
export const TEXT_BOXES: ModeName[] = ['lyrics', 'chords']
