// Bringing a browser's library and a place's into step, by whole score. A
// write names the revision it replaces, so of two devices that changed one
// score while apart only the first is taken. The second then keeps both:
// its own stays the score, and the other device's becomes a second score
// beside it. Nothing is merged, and nothing is lost.
//
// A place is not trusted: what it hands out must open with the person's own
// key as the score, the revision, and the kind it is said to be, and a
// score is never taken back to a revision before the one last seen.

import { scoreFromFile, scoreToFile, type Score } from '@gakufu/core'
import { MovedOn, PlaceError, type Held, type Place } from './client.ts'
import { MOST_CHANGES, type Change } from './contract.ts'
import { seal, SealError, unseal } from './sealing.ts'

// A score of the browser's library, as syncing sees it.
export type Local = {
  id: string
  score: Score
  isDeleted: boolean
  // The place's revision it was last in step with, if it ever was.
  rev: number | undefined
  // Whether the place is still to be told of it as it is.
  isChanged: boolean
  // When it was last stored, which tells whether it has been since.
  updated: number
}

// The browser's library, as syncing reads and writes it. Each write is made
// only where the score is still as `seen` had it, and resolves with whether
// it was: an edit made in between is never written over.
export type LocalLibrary = {
  list(): Promise<Local[]>
  // Whether a score is open in the editor, which saves over what is stored.
  isOpen(id: string): boolean
  // Stores what the place has as revision `rev`: a score, or none for one
  // that was deleted, where `seen` is the score it replaces, if there is one.
  take(
    id: string,
    score: Score | undefined,
    rev: number,
    seen: Local | undefined,
  ): Promise<boolean>
  // Notes that a score stands on the place's revision `rev`: in step with
  // it when `isSent`, or still to be sent in its place.
  standOn(seen: Local, rev: number, isSent: boolean): Promise<boolean>
  // Adds a score that is to be sent as a new one, unless its id is there.
  add(score: Score): Promise<void>
}

// Thrown when a place hands out what the person never sealed, or takes a
// score back to an earlier revision. Nothing of the library is changed.
export class PlaceLies extends Error {}

// Why a place took nothing of a score, of those it may refuse one for:
// the score is too large for it, or the person's room there is full.
export type Refusal = 'tooLarge' | 'full'

export type Synced = {
  // The change number to ask the place from the next time.
  since: number
  // How many scores were found changed on two devices, and kept as two.
  copies: number
  // How many of the place's changes wait for a score to be closed.
  waiting: number
  refused?: Refusal
}

const REFUSALS: Record<number, Refusal> = { 413: 'tooLarge', 507: 'full' }

// The title of a score that another device changed while this one did.
function copyTitle(title: string): string {
  return `${title} (from another device)`
}

// A score as its file, with nothing left of how it was built, so that two
// of the same music are the same text.
function written(score: Score): string {
  return scoreToFile(scoreFromFile(scoreToFile(score), score.id))
}

export async function sync(
  place: Place,
  library: LocalLibrary,
  sealing: CryptoKey,
  since: number,
): Promise<Synced> {
  let copies = 0
  let refused: Refusal | undefined

  // The score a place holds, or none for one that was deleted.
  async function opened(id: string, held: Held): Promise<Score | undefined> {
    const kind = held.isDeleted ? 'deleted' : 'score'
    try {
      const file = await unseal(sealing, { id, rev: held.rev, kind }, held.body)
      return held.isDeleted ? undefined : scoreFromFile(file, id)
    } catch (error) {
      if (error instanceof SealError) throw new PlaceLies(error.message)
      throw error
    }
  }

  // Brings one score into step with what the place has of it, and resolves
  // with whether that was done. What is still to be sent stays so.
  async function meet(id: string, local: Local | undefined): Promise<boolean> {
    const held = await place.read(id)
    if (!held || (local?.rev !== undefined && held.rev < local.rev)) {
      throw new PlaceLies('The place no longer has what it had')
    }
    const theirs = await opened(id, held)
    if (!local) {
      return theirs ? library.take(id, theirs, held.rev, undefined) : true
    }
    if (!local.isChanged || (local.isDeleted && theirs)) {
      // An edit made elsewhere outlives a deletion made here.
      return library.take(id, theirs, held.rev, local)
    }
    if (!theirs) {
      // An edit made here outlives a deletion made elsewhere.
      return library.standOn(local, held.rev, local.isDeleted)
    }
    if (written(theirs) === written(local.score)) {
      return library.standOn(local, held.rev, true)
    }
    await library.add({
      ...theirs,
      id: `${id}-from-${held.rev}`,
      title: copyTitle(theirs.title),
    })
    copies += 1
    return library.standOn(local, held.rev, false)
  }

  async function send(local: Local): Promise<void> {
    const rev = (local.rev ?? 0) + 1
    const kind = local.isDeleted ? 'deleted' : 'score'
    const file = local.isDeleted ? '' : scoreToFile(local.score)
    const body = await seal(sealing, { id: local.id, rev, kind }, file)
    try {
      await place.write(local.id, body, local.rev, local.isDeleted)
    } catch (error) {
      if (error instanceof MovedOn) {
        // Another device was first: it is sent again once the two have met.
        await meet(local.id, local)
        return
      }
      const reason = error instanceof PlaceError && REFUSALS[error.status ?? 0]
      if (!reason) throw error
      refused ??= reason
      return
    }
    await library.standOn(local, rev, true)
  }

  const changes: Change[] = []
  let reached = since
  for (;;) {
    const page = await place.changes(reached)
    changes.push(...page.changes)
    reached = Math.max(reached, page.seq)
    if (page.changes.length < MOST_CHANGES) break
  }

  const locals = new Map((await library.list()).map((one) => [one.id, one]))
  const waiting: number[] = []
  for (const change of changes) {
    const local = locals.get(change.id)
    if (local?.rev !== undefined && change.rev < local.rev) {
      throw new PlaceLies('The place went back to an earlier revision')
    }
    if (local?.rev === change.rev) continue
    const isMet = !library.isOpen(change.id) && (await meet(change.id, local))
    if (!isMet) waiting.push(change.seq)
  }

  // What met another device's change in the first round is sent in the
  // second, on the revision it met.
  for (const _round of [1, 2]) {
    for (const local of await library.list()) {
      if (local.isChanged) await send(local)
    }
    if (refused) break
  }

  const [firstWaiting] = waiting
  return {
    since: firstWaiting === undefined ? reached : firstWaiting - 1,
    copies,
    waiting: waiting.length,
    ...(refused && { refused }),
  }
}
