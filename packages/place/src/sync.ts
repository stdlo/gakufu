// Bringing a browser's library and a place's into step, by whole score. What is
// said here of a score goes for a song as well. A write names the revision it
// replaces, so of two devices that changed one score while apart only the first
// is taken. The second then keeps both: its own stays the score, and the other
// device's becomes a second score beside it. The music is never merged, and
// nothing is lost. Which measures were compared with the original page can be
// told apart by measure, so where only that was changed on both, the two stay one
// score. What is of a book's pages has such parts too, as the lines written on a
// page, and there the library makes one of the two.
//
// A place is not trusted: what it hands out must open with the person's own
// key as the score, the revision, and the kind it is said to be, and a
// score is never taken back to a revision before the one last seen. A
// score the place answers wrongly for is left as it is, and the others
// are synced all the same.

import { sha256, toBase64Url, utf8 } from './bytes.ts'
import {
  MovedOn,
  PlaceError,
  PlaceLies,
  type Held,
  type Place,
} from './client.ts'
import {
  fromAnotherDevice,
  keptOf,
  NewerContent,
  sealedText,
  tickedTogether,
  written,
  type AnyContent,
  type Content,
  type KeptContent,
  type OfPages,
} from './content.ts'
import { MOST_CHANGES, type Changes } from './contract.ts'
import type { Refusals } from './refusals.ts'
import { seal, SealError, unseal } from './sealing.ts'

// A write to the place whose answer has not come: the revision it makes,
// the hash of what was sent, and the mark the score's record had here when
// it was sealed. When the answer never comes, these tell the device's own
// write from another device's.
export type Sending = { rev: number; hash: string; written: string }

// A score of the browser's library, as syncing sees it: all but the music,
// which is read when it is needed.
export type Local = {
  id: string
  isDeleted: boolean
  // When its owner last changed it, on whichever device.
  updated: number
  // The place's revision it was last in step with, if it ever was.
  rev: number | undefined
  // Whether the place is still to be told of it as it is.
  isChanged: boolean
  // The mark of its record here, which each write of it makes anew:
  // edited, deleted, put back, or replaced by what a place had. It tells
  // whether it has been written since.
  written: string
  sending: Sending | undefined
  // The files it names at the place, by their ids, where it is known of any.
  files?: string[]
  // It is not sent yet: files it names are still to be stored.
  isHeld?: boolean
}

// The browser's library, as syncing reads and writes it. Each write is made
// only where the score is still as `seen` had it, and resolves with whether
// it was: an edit made in between is never written over.
export type LocalLibrary = {
  list(): Promise<Local[]>
  // The music of a score, or none where the score has been written since it
  // was as `seen` has it, or is deleted.
  read(seen: Local): Promise<AnyContent | undefined>
  // Stores what the place has as revision `rev`: a score, or none for one
  // that was deleted, where `seen` is the score it replaces, if there is
  // one. With `isToBeSent` it is not all the place has, and still goes there. A
  // score that is open in an editor, which saves over what is stored, is left
  // where the editor can't show the change now.
  take(
    id: string,
    kept: KeptContent | undefined,
    rev: number,
    seen: Local | undefined,
    isToBeSent: boolean,
  ): Promise<boolean>
  // Makes one of what is here and what the place has as revision `rev`, where
  // both were changed since `base`, if that is still known. It stands on that
  // revision then, and is still to be sent where the place lacks some of it.
  join(
    seen: Local,
    theirs: KeptContent & { pages: OfPages },
    base: AnyContent | undefined,
    rev: number,
  ): Promise<boolean>
  // Notes that a score stands on the place's revision `rev`: in step with
  // it when `isSent`, or still to be sent in its place. No write to the
  // place is under way for it any longer.
  standOn(seen: Local, rev: number, isSent: boolean): Promise<boolean>
  // Notes the write that is about to be sent for a score, or that none is
  // under way for it any longer.
  noteSending(seen: Local, sending: Sending | undefined): Promise<boolean>
  // Notes that the place has a newer revision of a score, `rev`, that could
  // not be taken yet.
  noteWaiting(id: string, rev: number): Promise<void>
  // Notes that the place lacks files that something here names, which are then
  // to be stored there again before it is sent.
  noteFilesLacking(seen: Local): Promise<void>
  // Adds a score that is to be sent as a new one, unless its id is there.
  add(id: string, kept: Content & { updated: number }): Promise<void>
  // Unties every score from the place's revisions, so that each is met
  // anew.
  forget(): Promise<void>
}

// How far syncing with a place has come: the change number to ask it from,
// and the id of its store, once it has been asked.
export type Reached = { since: number; store: string | undefined }

// Keeps how far a sync has come, to tell the next one where to go on and
// whether the place's store is still the same one. A sync notes it as it
// goes, so that one that is cut short is gone on with and not begun again.
export type NoteReached = (
  reached: Reached & { store: string },
) => Promise<void>

// What a sync has found so far of what it tells at its end. The sync adds to
// it as it goes, so that one that goes on with a sync cut short is given what
// that one found: a score that could not be brought into step is then not
// tried again before all the others have had their turn.
export type Found = {
  // How many scores were found changed on two devices, and kept as two.
  copies: number
  // The scores the place answered wrongly for, and those a newer Gakufu
  // wrote that this one can't open, by id. Each is left as it is here.
  wrong: Set<string>
  newer: Set<string>
  // Those whose write the place refused, by id. While they are as they were
  // then, they wait for the next sync, however long this one takes.
  refused: Set<string>
}

export function nothingFound(): Found {
  return { copies: 0, wrong: new Set(), newer: new Set(), refused: new Set() }
}

export type Synced = {
  copies: number
  // How many of the place's changes wait for an open score to take them.
  waiting: number
  // How many scores are still to be sent, of those the place may yet take:
  // each was changed here, or by another device, while the sync ran, or
  // the sync only asked.
  unsent: number
  // How many more wait for the files they name, which no sync sends.
  held: number
  wrong: string[]
  newer: string[]
  // Why the place refused the first of those it refused, as they are.
  refused?: Error
}

// Whether the place answered, and said no: one that was not reached did not.
const isRefusal = (error: unknown): error is PlaceError =>
  error instanceof PlaceError && error.status !== undefined

// Whether a refusal is of the one score alone, so that the others are sent all
// the same: it is too large, or there is no room for it.
const isOfOne = ({ status }: PlaceError) => status === 413 || status === 507

// What a score is as its owner has it: another text once they changed it, and
// the same however often its record is written anew by syncing itself.
const asOwned = ({ isDeleted, updated }: Local) =>
  isDeleted ? 'deleted' : String(updated)

async function hashOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return toBase64Url(await sha256(bytes))
}

// The id of the second score that another device's version of a score
// becomes: the same for the same version, so that making it twice makes
// one, and another for any other, at whichever place it was met.
async function copyId(id: string, theirs: AnyContent): Promise<string> {
  const hash = await hashOf(utf8(`${id}\n${written(theirs, id)}`))
  return hash.slice(0, 24)
}

// Brings the two into step. With `isAsking` it takes what the place has and
// sends nothing: what is unsent is then only counted. `refusals` holds what the
// place refused, from one sync to the next.
export async function sync(
  place: Place,
  library: LocalLibrary,
  sealing: CryptoKey,
  reached: Reached,
  note: NoteReached,
  found: Found,
  refusals: Refusals,
  isAsking: boolean,
): Promise<Synced> {
  const { wrong, newer } = found
  const isLeft = (id: string) => wrong.has(id) || newer.has(id)

  // The score a place holds, or none for one that was deleted.
  async function opened(
    id: string,
    held: Held,
  ): Promise<KeptContent | undefined> {
    const kind = held.isDeleted ? 'deleted' : 'score'
    try {
      const text = await unseal(sealing, { id, rev: held.rev, kind }, held.body)
      return held.isDeleted ? undefined : keptOf(text, id)
    } catch (error) {
      if (error instanceof SealError) throw new PlaceLies(error.message)
      throw error
    }
  }

  // What a score was at an earlier revision, where the place still has that.
  async function earlier(
    id: string,
    rev: number | undefined,
  ): Promise<AnyContent | undefined> {
    const held = rev === undefined ? undefined : await place.read(id, rev)
    return held && opened(id, held)
  }

  // A score as it stands once its write whose answer never came is
  // accounted for. Where the place has that write, as its latest or as a
  // revision before, the score stands on it: in step with it, unless it
  // was written here after that was sealed.
  async function afterOwn(
    local: Local,
    sending: Sending,
    held: Held,
  ): Promise<Local> {
    const isLatest = held.rev === sending.rev
    const then =
      isLatest || held.rev < sending.rev
        ? held
        : await place.read(local.id, sending.rev)
    const isOwn =
      then?.rev === sending.rev && (await hashOf(then.body)) === sending.hash
    if (!isOwn) return local
    await library.standOn(
      { ...local, written: sending.written },
      sending.rev,
      true,
    )
    return {
      ...local,
      rev: sending.rev,
      isChanged: local.written !== sending.written,
      sending: undefined,
    }
  }

  // Brings one score into step with what the place has of it, and resolves
  // with whether that was done. What is still to be sent stays so.
  async function meet(id: string, listed: Local | undefined): Promise<boolean> {
    const held = await place.read(id)
    const sending = listed?.sending
    if (!held && listed && sending && listed.rev === undefined) {
      // A new score's first write never arrived: it is sent as if it had
      // never been tried.
      return library.noteSending(listed, undefined)
    }
    if (!held) throw new PlaceLies('The place no longer has what it had')
    const local =
      listed && sending ? await afterOwn(listed, sending, held) : listed
    if (local?.rev !== undefined && held.rev < local.rev) {
      throw new PlaceLies('The place no longer has what it had')
    }
    if (local && held.rev === local.rev) {
      // The place has nothing newer. A write that never arrived is sent
      // as if it had never been tried.
      return local.sending ? library.noteSending(local, undefined) : true
    }
    const theirs = await opened(id, held)
    if (!local) {
      return theirs
        ? library.take(id, theirs, held.rev, undefined, false)
        : true
    }
    if (!local.isChanged || (local.isDeleted && theirs)) {
      // An edit made elsewhere outlives a deletion made here.
      return library.take(id, theirs, held.rev, local, false)
    }
    if (!theirs) {
      // An edit made here outlives a deletion made elsewhere.
      return library.standOn(local, held.rev, local.isDeleted)
    }
    // Written here since, the score is met as it is then.
    const ours = await library.read(local)
    if (!ours) return false
    if (written(theirs, id) === written(ours, id)) {
      return library.standOn(local, held.rev, true)
    }
    const base = await earlier(id, local.rev)
    if ('pages' in theirs) return library.join(local, theirs, base, held.rev)
    const together = tickedTogether(ours, theirs, base)
    if (together) {
      const updated = Math.max(local.updated, theirs.updated)
      const isToBeSent = written(together, id) !== written(theirs, id)
      const kept = { ...together, updated }
      return library.take(id, kept, held.rev, local, isToBeSent)
    }
    await library.add(await copyId(id, theirs), fromAnotherDevice(theirs))
    found.copies += 1
    return library.standOn(local, held.rev, false)
  }

  // Does one score's part of syncing, and resolves with whether it was
  // done. A score the place answers wrongly for, or that this Gakufu can't
  // open, is left as it is, so that it holds no other score up.
  async function unlessWrong(
    id: string,
    part: () => Promise<boolean>,
  ): Promise<boolean> {
    try {
      return await part()
    } catch (error) {
      if (error instanceof NewerContent) newer.add(id)
      else if (error instanceof PlaceLies) wrong.add(id)
      else throw error
      return false
    }
  }

  async function send(local: Local): Promise<boolean> {
    // The last write's answer never came: what became of it is found out
    // first, and the score is sent in the next round.
    if (local.sending) return meet(local.id, local)
    const { id, updated } = local
    const rev = (local.rev ?? 0) + 1
    const content = local.isDeleted ? undefined : await library.read(local)
    // Written here since, the score is sent as it is then.
    if (!content && !local.isDeleted) return false
    const body = content
      ? await seal(
          sealing,
          { id, rev, kind: 'score' },
          sealedText({ ...content, updated }),
        )
      : await seal(sealing, { id, rev, kind: 'deleted' }, '')
    const sending = { rev, hash: await hashOf(body), written: local.written }
    if (!(await library.noteSending(local, sending))) return false
    try {
      const { files } = local
      await place.write(local.id, body, local.rev, local.isDeleted, files)
    } catch (error) {
      // Another device was first: it is sent again once the two have met.
      if (error instanceof MovedOn) return meet(local.id, local)
      if (!isRefusal(error)) throw error
      refusals.note(local.id, asOwned(local), error)
      found.refused.add(local.id)
      if (error.reason === 'noFile') {
        await library.noteFilesLacking(local)
        return false
      }
      if (!isOfOne(error)) throw error
      // The place took nothing, so no write is under way.
      await library.noteSending(local, undefined)
      return false
    }
    refusals.forget(local.id)
    // What was deleted makes room for what there was none for.
    if (local.isDeleted) refusals.clear()
    return library.standOn(local, rev, true)
  }

  // The store that answered, which is one store for the whole of a sync.
  let store: string | undefined

  // The changes the place lists after change number `from`, as many as one
  // answer holds.
  async function listedAfter(from: number): Promise<Changes> {
    const listed = await place.changes(from)
    store ??= listed.store
    if (listed.store !== store) throw new PlaceLies('Not one store')
    let last = from
    for (const change of listed.changes) {
      // A list that does not go on would be asked for without end.
      if (change.seq <= last) throw new PlaceLies('Not a list in order')
      last = change.seq
    }
    return listed
  }

  // The number of the last change before which every change is met.
  let since = reached.since
  let listed = await listedAfter(since)
  if (store === undefined) throw new PlaceLies('The place named no store')
  const isAnother = reached.store !== undefined && store !== reached.store
  if (isAnother || listed.seq < since) {
    // The store is not the one this library was in step with: it is
    // another, whatever it has been given since, or it has fewer changes
    // than it had. Every score is met anew, as at a place just chosen. The
    // store is noted once that is so, and before any score is met: a sync
    // cut short after this goes on with what it met, and one cut short
    // before it forgets again, which does no harm.
    await library.forget()
    since = 0
    await note({ since, store })
    listed = await listedAfter(since)
  }

  const locals = new Map((await library.list()).map((one) => [one.id, one]))
  let isMetSoFar = true
  // Why the place refused to give the first of those it would not give.
  let ungiven: Error | undefined
  // The scores whose change could not be taken, each with its revision.
  const waiting = new Map<string, number>()
  for (;;) {
    for (const change of listed.changes) {
      const local = locals.get(change.id)
      // What is here as the place has it, and a deletion of a score that
      // is not here, are met without asking.
      let isMet = local ? local.rev === change.rev : change.deleted
      if (!isMet && !isLeft(change.id)) {
        const [asked, as] = [`${change.id} read`, String(change.rev)]
        if (!refusals.isWaiting(asked, as)) {
          isMet = await unlessWrong(change.id, async () => {
            if (local?.rev !== undefined && change.rev < local.rev) {
              throw new PlaceLies('The place went back to an earlier revision')
            }
            try {
              return await meet(change.id, local)
            } catch (error) {
              if (isRefusal(error)) refusals.note(asked, as, error)
              throw error
            }
          })
        }
        // Noted as it is met, so that a sync cut short goes on from here.
        if (isMet && isMetSoFar) await note({ since: change.seq, store })
        if (!isMet && !isLeft(change.id)) {
          waiting.set(change.id, change.rev)
          ungiven ??= refusals.whyOf(asked, as)
        }
      }
      isMetSoFar &&= isMet
      if (isMetSoFar) since = change.seq
    }
    const last = listed.changes.at(-1)
    if (!last || listed.changes.length < MOST_CHANGES) break
    listed = await listedAfter(last.seq)
  }
  await note({ since, store })

  // Why the place refused the first of the scores that are still to be sent, of
  // those it refused as they are.
  let refused: Error | undefined
  // How many wait for the files they name to be stored.
  let held = 0

  // The scores that are still to be sent, but for those that are left, those
  // that wait for their files, and those the place refused in this sync or a
  // while ago.
  async function toSend(): Promise<Local[]> {
    const changed = (await library.list()).filter(
      ({ id, isChanged }) => isChanged && !isLeft(id),
    )
    const whyOf = (one: Local) => refusals.whyOf(one.id, asOwned(one))
    const waits = (one: Local) =>
      refusals.isWaiting(one.id, asOwned(one)) ||
      (found.refused.has(one.id) && whyOf(one) !== undefined)
    refused = changed.map(whyOf).find((why) => why !== undefined)
    held = changed.filter(({ isHeld }) => isHeld).length
    return changed.filter((one) => !one.isHeld && !waits(one))
  }

  // What met another device's change in the first round is sent in the
  // second, on the revision it met.
  let unsent = await toSend()
  const rounds = isAsking ? 0 : 2
  for (let round = 1; round <= rounds && unsent.length > 0; round += 1) {
    for (const local of unsent) {
      const isMet = await unlessWrong(local.id, () => send(local))
      if (isMet) waiting.delete(local.id)
    }
    unsent = await toSend()
  }
  for (const [id, rev] of waiting) await library.noteWaiting(id, rev)

  return {
    copies: found.copies,
    waiting: waiting.size,
    unsent: unsent.length,
    held,
    wrong: [...wrong],
    newer: [...newer],
    ...((refused ?? ungiven) && { refused: refused ?? ungiven }),
  }
}
