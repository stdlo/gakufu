// The sounds a part can be played in: what the app calls each, and how large
// those played from recordings are.

import type { ImportedSound, Instrument, Sound } from '@gakufu/core'
import {
  bytesCome,
  isImported,
  isSampled,
  OWN_SOUND,
  sampleFilesOf,
} from '@gakufu/playback'
import { megabytes, sizeOf } from './sizeOf.ts'

// One of the app's own sounds, or one of a soundfont.
export type AnySound = Sound | ImportedSound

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
  return `Loads ${sizeOf(sampleFilesOf(sound).bytes)}`
}

// The instrument whose notes show a sound off: its own, or the one whose
// recordings it is.
export function instrumentOf(sound: Sound): Instrument {
  return isSampled(sound) ? OWN_SOUND[sound] : sound
}

function named(sounds: AnySound[]): string {
  const names = sounds.map(
    (sound) => `“${isImported(sound) ? sound.name : SOUND_NAMES[sound]}”`,
  )
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(names)
}

// What is said when the recordings of a sound, or of several, couldn't be
// fetched. A score then plays in the app's own sound.
export function notLoadedNotice(sounds: Sound[]): string {
  return `${named(sounds)} didn’t load. Check the network, then try again.`
}

// What is said while sounds that are to be heard are on their way: how much of
// them has come, until all of it has and they are only made ready.
export function loadingNotice(sounds: Sound[]): string {
  const sampled = sounds.filter(isSampled)
  const come = sampled.reduce((sum, sound) => sum + bytesCome(sound), 0)
  const all = sampled.reduce((sum, one) => sum + sampleFilesOf(one).bytes, 0)
  const loading = `${named(sounds)} ${sounds.length > 1 ? 'are' : 'is'} loading.`
  if (come >= all) return loading
  return `${loading} ${megabytes(come)} of ${sizeOf(all)}.`
}

// What is said as the app's own sound starts to play in place of sounds that
// are still on their way.
export function notReadyNotice(sounds: AnySound[]): string {
  const areNot = sounds.length > 1 ? 'aren’t' : 'isn’t'
  return `${named(sounds)} ${areNot} ready yet. The app’s own plays.`
}

// The same in place of sounds whose recordings couldn't be fetched.
export function standsInNotice(sounds: Sound[]): string {
  return `${named(sounds)} didn’t load. The app’s own plays.`
}
