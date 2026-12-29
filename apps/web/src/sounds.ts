// The sounds a part can be played in: what the app calls each, how large
// those played from recordings are, and the choosing of one.

import { setSound, type Instrument, type Sound } from '@gakufu/core'
import { isSampled, OWN_SOUND, sampleFilesOf } from '@gakufu/playback'
import { display, partAtSelection, type Editor } from './editor.ts'

// Each sound in the order it is listed: an instrument's own first, then
// the recordings of that instrument.
export const SOUND_CHOICES: Sound[] = [
  'piano',
  'grand-piano',
  'guitar',
  'nylon-guitar',
  'steel-guitar',
  'recorder',
  'baroque-recorder',
  'flute',
]

// Each sound as a choice; inside a sentence it is lower case.
export const SOUND_NAMES: Record<Sound, string> = {
  piano: 'Piano',
  'grand-piano': 'Grand piano',
  guitar: 'Guitar',
  'nylon-guitar': 'Nylon-string guitar',
  'steel-guitar': 'Steel-string guitar',
  recorder: 'Recorder',
  'baroque-recorder': 'Baroque recorder',
  flute: 'Flute',
}

// What is shown beside a sound's name: how much is fetched for one that is
// played from recordings.
export function detailOf(sound: Sound): string {
  if (!isSampled(sound)) return 'Made here'
  return `${(sampleFilesOf(sound).bytes / 1_000_000).toFixed(1)} MB`
}

// The instrument whose notes show a sound off: its own, or the one whose
// recordings it is.
export function instrumentOf(sound: Sound): Instrument {
  return isSampled(sound) ? OWN_SOUND[sound] : sound
}

// Chooses the sound of the part the selection is in. It is how the score
// is played and no edit of the music, so it works while viewing and undo
// doesn't step through it.
export function chooseSound(editor: Editor, sound: Sound): Editor {
  const part = partAtSelection(editor)
  return display(editor, (score) => setSound(score, part, sound))
}

function named(sounds: Sound[]): string {
  const names = sounds.map((sound) => `“${SOUND_NAMES[sound]}”`)
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(names)
}

// What is said when a sound's recordings couldn't be fetched: where it was
// to be heard, where it was chosen, and where a score with it is played.
export function notHeardNotice(sound: Sound): string {
  return (
    `${named([sound])} couldn’t be fetched. Check the network, then press ` +
    '“Hear” again.'
  )
}

export function notFetchedNotice(sound: Sound): string {
  return (
    `${named([sound])} couldn’t be fetched, so this part plays in the app’s ` +
    'own sound for now. Check the network, then choose it again.'
  )
}

export function notPlayedNotice(sounds: Sound[]): string {
  return (
    `${named(sounds)} couldn’t be fetched, so ` +
    `${sounds.length === 1 ? 'it plays' : 'they play'} in the app’s own ` +
    'sound for now. Check the network, then press Play again.'
  )
}
