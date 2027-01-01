// The takes that were recorded, kept in this browser until they are deleted.
// They have a database of their own, since a recording is large, is of no use
// to the library, and never leaves the device.

import type {
  Instrument,
  KeySignature,
  TakeGrid,
  TimeSignature,
} from '@gakufu/core'
import type { BeatMap, Likeness, TakeNote } from '@gakufu/tools'
import { PlayInRefused } from '../../playInRefusal.ts'

// What was played, by which it is heard: a voice and a recorder one note at a
// time, a guitar and a piano in chords, and a MIDI keyboard by its keys.
export type Played = 'voice' | 'recorder' | 'guitar' | 'piano' | 'midi'

// What a recording is heard as, where a MIDI keyboard needs no hearing.
export type Recorded = Exclude<Played, 'midi'>

export function isOneLine(played: Played): boolean {
  return played === 'voice' || played === 'recorder'
}

// The instrument that music is written for which was played so.
export function instrumentFor(played: Played): Instrument {
  if (played === 'guitar') return 'guitar'
  return isOneLine(played) ? 'recorder' : 'piano'
}

// What is worked on in a take, all of which undo goes back over.
export type Worked = {
  title: string
  notes: TakeNote[]
  // What its notes were heard as, where that is not what was chosen before it
  // was recorded.
  heardAs?: Recorded
  // Nothing while nobody has said where the beats are.
  beats?: BeatMap
  // The tempo it was meant to be played at, in beats a minute, where that is
  // known. It is what the beats are guessed by.
  pace?: number
  time: TimeSignature
  // Nothing while the key is what the notes say.
  key?: KeySignature
  grid: TakeGrid
  instrument: Instrument
}

export type Take = {
  id: string
  // When it was made, in milliseconds.
  made: number
  played: Played
  // Samples a second of what was recorded, and how long it is.
  rate: number
  seconds: number
  // Whether its notes were heard, or are still to be: the page may be closed
  // while it records.
  isHeard: boolean
  // What its sound is like, once that was looked into.
  like?: Likeness
  // When it was deleted, for one that is in the trash.
  deleted?: number
  worked: Worked
}

const DATABASE = 'gakufu.takes'
const TAKES = 'takes'
// The sound of a take in the lots it came in, each under the take's id and its
// number.
const SOUNDS = 'sounds'
const BYTES_A_SAMPLE = 2

const TAKE_DELETED = 'This take was deleted.'

let opened: Promise<IDBDatabase> | undefined

function settled<Result>(request: IDBRequest<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error))
  })
}

function open(): Promise<IDBDatabase> {
  if (opened) return opened
  const request = indexedDB.open(DATABASE, 1)
  request.addEventListener('upgradeneeded', () => {
    request.result.createObjectStore(TAKES, { keyPath: 'id' })
    request.result.createObjectStore(SOUNDS)
  })
  opened = settled(request)
  // One that is refused now may be given later.
  opened.catch(() => {
    opened = undefined
  })
  return opened
}

// Settles once what a transaction writes is on the device.
function written(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', () => reject(transaction.error))
  })
}

// Does something with the two stores, and settles once it is on the device.
async function write(
  act: (takes: IDBObjectStore, sounds: IDBObjectStore) => void,
): Promise<void> {
  const database = await open()
  const transaction = database.transaction([TAKES, SOUNDS], 'readwrite')
  const done = written(transaction)
  try {
    act(transaction.objectStore(TAKES), transaction.objectStore(SOUNDS))
    // Without this it waits for the page once more, which may be closed by then.
    transaction.commit()
  } catch (error) {
    // Half of it is not kept either.
    transaction.abort()
    await done.catch(() => undefined)
    throw error
  }
  await done
}

// Every lot of a take's sound.
function soundOf(id: string): IDBKeyRange {
  return IDBKeyRange.bound([id], [id, Infinity])
}

export function keepTake(take: Take): Promise<void> {
  return write((takes) => takes.put(take))
}

// Keeps the next lot of a take's sound, with the take as it is by then.
export function keepSound(
  take: Take,
  lot: number,
  samples: Int16Array<ArrayBuffer>,
): Promise<void> {
  return write((takes, sounds) => {
    takes.put(take)
    sounds.put(samples, [take.id, lot])
  })
}

// Keeps a take with every lot of its sound, or nothing of it where there is no
// room for all.
export function keepWhole(
  take: Take,
  lots: Int16Array<ArrayBuffer>[],
): Promise<void> {
  return write((takes, sounds) => {
    takes.put(take)
    for (const [lot, samples] of lots.entries()) {
      sounds.put(samples, [take.id, lot])
    }
  })
}

// Changes a take as it is kept by then, whatever has become of it since it was
// last read, and settles with the whole of it.
export async function changeTake(
  id: string,
  change: Partial<Take>,
): Promise<Take> {
  const database = await open()
  const transaction = database.transaction(TAKES, 'readwrite')
  const done = written(transaction)
  const takes = transaction.objectStore(TAKES)
  const kept: Take | undefined = await settled(takes.get(id))
  if (!kept) throw new PlayInRefused(TAKE_DELETED)
  const take = { ...kept, ...change }
  takes.put(take)
  await done
  return take
}

// A take as it is kept now.
export async function takeOf(id: string): Promise<Take> {
  const database = await open()
  const take: Take | undefined = await settled(
    database.transaction(TAKES).objectStore(TAKES).get(id),
  )
  if (!take || take.deleted !== undefined) throw new PlayInRefused(TAKE_DELETED)
  return take
}

// Every take, the newest first.
export async function keptTakes(): Promise<Take[]> {
  const database = await open()
  const all: Take[] = await settled(
    database.transaction(TAKES).objectStore(TAKES).getAll(),
  )
  return all.toSorted((a, b) => b.made - a.made)
}

// What was recorded of a take, from -1 to 1.
export async function soundOfTake(
  id: string,
): Promise<Float32Array<ArrayBuffer>> {
  const database = await open()
  const lots: Int16Array[] = await settled(
    database.transaction(SOUNDS).objectStore(SOUNDS).getAll(soundOf(id)),
  )
  const samples = new Float32Array(
    lots.reduce((length, lot) => length + lot.length, 0),
  )
  let filled = 0
  for (const lot of lots) {
    for (const [index, sample] of lot.entries()) {
      samples[filled + index] = sample / 32767
    }
    filled += lot.length
  }
  return samples
}

// Takes one that is no take after all off the device.
export function forgetTake(id: string): Promise<void> {
  return write((takes, sounds) => {
    takes.delete(id)
    sounds.delete(soundOf(id))
  })
}

// Deletes for good what is in the trash, but not one that another tab has put
// back since it was listed.
export async function deleteForGood(listed: Take[]): Promise<void> {
  const database = await open()
  const transaction = database.transaction([TAKES, SOUNDS], 'readwrite')
  const done = written(transaction)
  const takes = transaction.objectStore(TAKES)
  for (const { id } of listed) {
    const take: Take | undefined = await settled(takes.get(id))
    if (take?.deleted === undefined) continue
    takes.delete(id)
    transaction.objectStore(SOUNDS).delete(soundOf(id))
  }
  await done
}

// The room that takes use, in bytes, as far as their sound goes. Their notes
// are nothing beside it.
export function roomOf(takes: Take[]): number {
  return takes.reduce(
    (sum, { rate, seconds }) => sum + rate * seconds * BYTES_A_SAMPLE,
    0,
  )
}
