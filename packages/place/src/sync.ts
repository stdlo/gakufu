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
// score is never taken back to a revision before the one last seen.
//
// What goes wrong with one score is that score's alone, whether the place
// answers wrongly for it, or refuses it, or this device can't open or store it:
// it is left as it is, and the others come and go all the same.

import { sha256, toBase64Url, utf8 } from './bytes.ts'
import {
  MovedOn,
  OtherProtocol,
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
import { MOST_CHANGES, type Change, type Changes } from './contract.ts'
import type { Refusals } from './refusals.ts'
import { seal, SealError, unseal } from './sealing.ts'

// What the sealed word that a score was deleted says where that was for good. It
// is empty otherwise, and a Gakufu that knows only of that takes either for a
// deletion that can be taken back.
const FOR_GOOD = 'for good'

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
  // It was deleted for good here, which the other devices are to be told.
  isForGood?: boolean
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

// What the library is to note of what it takes: that it is all the place has, or
// not and still goes there, or that it is a deletion for good, after which it can
// not be put back here either.
export type TakenAs = 'whole' | 'toBeSent' | 'forGood'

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
  // one. A score that is open in an editor, which saves over what is stored, is
  // left where the editor can't show the change now.
  take(
    id: string,
    kept: KeptContent | undefined,
    rev: number,
    seen: Local | undefined,
    as: TakenAs,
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
// that one found: a score that could not be sent is then not tried again before
// all the others have had their turn.
export type Found = {
  // How many scores were found changed on two devices, and kept as two.
  copies: number
  // Those that could not be sent, by id. While they are as they were then, they
  // wait for the next sync, however long this one takes.
  refused: Set<string>
}

export function nothingFound(): Found {
  return { copies: 0, refused: new Set() }
}

// Why one score could not be read or stored on this device, which is its
// `cause`: there was no room for it, as a rule. `title` is that of what the
// place has, where that is what was to be stored.
export class DeviceError extends Error {
  readonly title: string | undefined
  constructor(cause: unknown, title?: string) {
    super('This device could not do it', { cause })
    this.title = title
  }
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
  // The scores the place answered wrongly for, and those a newer Gakufu wrote
  // that this one can't open, by id. Each is left as it is here.
  wrong: string[]
  newer: string[]
  // The first of those that could not be sent as they are, or stored here, and
  // why: the place refused it, or this device failed at it.
  refused?: { id: string; why: Error }
}

// Whether the place answered, and said no: one that was not reached did not.
const isRefusal = (error: unknown): error is PlaceError =>
  error instanceof PlaceError && error.status !== undefined

// What the rule for refusals knows a place by that has done all it may in a day,
// and the day, which ends at midnight UTC: the next one is another.
const ALL_WRITES = 'all writes'
const today = () => String(Math.floor(Date.now() / (24 * 60 * 60 * 1000)))

function titleOf(content: AnyContent): string | undefined {
  if ('pages' in content) return undefined
  return 'song' in content ? content.song.title : content.score.title
}

// What a score is as its owner has it: another text once they changed it, and
// the same however often its record is written anew by syncing itself.
const asOwned = ({ isDeleted, updated }: Omit<Local, 'id'>) =>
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

export type Syncing = {
  place: Place
  library: LocalLibrary
  sealing: CryptoKey
  reached: Reached
  note: NoteReached
  found: Found
  // From one sync to the next, for as long as the app is open: what was refused,
  // and what was read and could not be stored here, by its score's id. That is
  // kept sealed as it came, so that storing it is tried again without asking for
  // it.
  refusals: Refusals
  unstored: Map<string, Held>
  // Whether it takes what the place has and sends nothing: what is unsent is
  // then only counted.
  isAsking: boolean
  // Aborted once the sync may not go on. Whatever fails then is of no score.
  stopped: AbortSignal
}

// A deletion as a place hands it out.
type Deletion = { isForGood: boolean }

const isDeletion = (theirs: KeptContent | Deletion): theirs is Deletion =>
  'isForGood' in theirs

// Brings the two into step.
export async function sync({
  place,
  library,
  sealing,
  reached,
  note,
  found,
  refusals,
  unstored,
  isAsking,
  stopped,
}: Syncing): Promise<Synced> {
  // Notes something here that costs no more than asking again where it can't be
  // noted, as on a device that is full.
  async function noteIfAble(noting: Promise<unknown>): Promise<void> {
    try {
      await noting
    } catch (error) {
      if (stopped.aborted) throw error
    }
  }

  // The score a place holds, or that it was deleted.
  async function opened(
    id: string,
    held: Held,
  ): Promise<KeptContent | Deletion> {
    const kind = held.isDeleted ? 'deleted' : 'score'
    try {
      const text = await unseal(sealing, { id, rev: held.rev, kind }, held.body)
      return held.isDeleted
        ? { isForGood: text === FOR_GOOD }
        : keptOf(text, id)
    } catch (error) {
      if (error instanceof SealError) throw new PlaceLies(error.message)
      if (error instanceof PlaceLies || error instanceof NewerContent) {
        throw error
      }
      // The person sealed it, and this app fails at it. Another may not.
      throw new NewerContent('It could not be opened', { cause: error })
    }
  }

  // What a score was at an earlier revision, where the place still has that. One
  // that can't be opened is as good as gone: an older place gives out a deletion
  // as if it were the score.
  async function earlier(
    id: string,
    rev: number | undefined,
  ): Promise<AnyContent | undefined> {
    const held = rev === undefined ? undefined : await place.read(id, rev)
    try {
      const then = held && (await opened(id, held))
      return then && !isDeletion(then) ? then : undefined
    } catch (error) {
      if (error instanceof PlaceLies || error instanceof NewerContent) {
        return undefined
      }
      throw error
    }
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

  // Brings one score into step with what the place has of it, as revision
  // `rev` where that is known, and resolves with whether that was done. What is
  // still to be sent stays so.
  async function meet(
    id: string,
    listed: Local | undefined,
    rev?: number,
  ): Promise<boolean> {
    const kept = unstored.get(id)
    const isLatest = kept !== undefined && kept.rev === rev
    const held = isLatest ? kept : await place.read(id)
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
    try {
      return await settle(id, local, theirs, held.rev)
    } catch (error) {
      if (!isOfDevice(error)) throw error
      unstored.set(id, held)
      const title = isDeletion(theirs) ? undefined : titleOf(theirs)
      throw new DeviceError(error, title)
    }
  }

  // Makes one of what is here of a score and what the place has as revision
  // `rev`, which is newer, or keeps the two.
  async function settle(
    id: string,
    local: Local | undefined,
    theirs: KeptContent | Deletion,
    rev: number,
  ): Promise<boolean> {
    if (isDeletion(theirs)) {
      if (!local) return true
      const { isForGood } = theirs
      if (!local.isChanged || (local.isDeleted && isForGood)) {
        const as = isForGood ? 'forGood' : 'whole'
        return library.take(id, undefined, rev, local, as)
      }
      // An edit made here outlives a deletion made elsewhere. One deleted for
      // good here is still to be told of where it was only deleted there.
      const isTold = local.isDeleted && !local.isForGood
      return library.standOn(local, rev, isTold)
    }
    if (!local || !local.isChanged || local.isDeleted) {
      // An edit made elsewhere outlives a deletion made here.
      return library.take(id, theirs, rev, local, 'whole')
    }
    // Written here since, the score is met as it is then.
    const ours = await library.read(local)
    if (!ours) return false
    if (written(theirs, id) === written(ours, id)) {
      return library.standOn(local, rev, true)
    }
    const base = await earlier(id, local.rev)
    if ('pages' in theirs) return library.join(local, theirs, base, rev)
    const together = tickedTogether(ours, theirs, base)
    if (together) {
      const updated = Math.max(local.updated, theirs.updated)
      const isToBeSent = written(together, id) !== written(theirs, id)
      const kept = { ...together, updated }
      const as = isToBeSent ? 'toBeSent' : 'whole'
      return library.take(id, kept, rev, local, as)
    }
    await library.add(await copyId(id, theirs), fromAnotherDevice(theirs))
    found.copies += 1
    return library.standOn(local, rev, false)
  }

  // Whether something went wrong on this device, with the one score that was
  // being read or stored, and neither at the place nor by the sync's end.
  function isOfDevice(error: unknown): boolean {
    return !(
      stopped.aborted ||
      error instanceof PlaceError ||
      error instanceof OtherProtocol ||
      error instanceof PlaceLies ||
      error instanceof NewerContent
    )
  }

  // Does one score's part of syncing, and resolves with whether it was done.
  // Why it was not is noted for the rule, which knows it by `what`, `as` it is
  // now, and it holds no other score up. Only what is wrong with the place as a
  // whole ends the sync.
  async function byTheRule(
    what: string,
    as: string,
    part: () => Promise<boolean>,
  ): Promise<boolean> {
    try {
      return await part()
    } catch (error) {
      if (error instanceof PlaceLies || error instanceof NewerContent) {
        refusals.leave(what, as, error)
        return false
      }
      if (isOfDevice(error)) {
        const isNamed = error instanceof DeviceError
        refusals.note(what, as, isNamed ? error : new DeviceError(error))
        return false
      }
      if (!isRefusal(error)) throw error
      if (error.reason === 'dayOver') refusals.note(ALL_WRITES, today(), error)
      else refusals.note(what, as, error)
      if (error.isOfOne) return false
      throw error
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
      : await seal(
          sealing,
          { id, rev, kind: 'deleted' },
          local.isForGood ? FOR_GOOD : '',
        )
    const sending = { rev, hash: await hashOf(body), written: local.written }
    if (!(await library.noteSending(local, sending))) return false
    try {
      const { files } = local
      await place.write(local.id, body, local.rev, local.isDeleted, files)
    } catch (error) {
      // Another device was first: it is sent again once the two have met.
      if (error instanceof MovedOn) return meet(local.id, local)
      if (isRefusal(error) && error.isOfOne) {
        // The place took nothing, so no write is under way. Where that can't be
        // noted, as once the sync was stopped, the next one finds it out, and
        // why the place refused is still what went wrong.
        const noting =
          error.reason === 'noFile'
            ? library.noteFilesLacking(local)
            : library.noteSending(local, undefined)
        await noting.catch(() => undefined)
      }
      throw error
    }
    refusals.forget(local.id)
    refusals.forget(ALL_WRITES)
    // What was deleted makes room for what there was none for.
    if (local.isDeleted) refusals.endWaits()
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
    refusals.clear()
    unstored.clear()
    since = 0
    await note({ since, store })
    listed = await listedAfter(since)
  }

  const locals = new Map((await library.list()).map((one) => [one.id, one]))
  let isMetSoFar = true
  const wrong: string[] = []
  const newer: string[] = []
  // The scores whose change could not be taken, each with its revision.
  const waiting = new Map<string, number>()
  // Those with a change that can't be taken as it is. They are not sent either:
  // the place would refuse them for that change.
  const stuck = new Set<string>()
  // The first that was refused or could not be stored here.
  let untaken: Synced['refused']

  // Takes one change of the place's, and resolves with whether that was done.
  async function takeChange(
    { id, rev }: Change,
    local: Local | undefined,
  ): Promise<boolean> {
    // While neither end has moved there is nothing new to be read.
    const rule = [`${id} coming`, `${rev} over ${local?.rev}`] as const
    if (!refusals.isWaiting(...rule)) {
      const isTaken = await byTheRule(...rule, async () => {
        if (local?.rev !== undefined && rev < local.rev) {
          throw new PlaceLies('The place went back to an earlier revision')
        }
        const isMet = await meet(id, local, rev)
        refusals.forget(rule[0])
        return isMet
      })
      if (isTaken) {
        unstored.delete(id)
        // Whatever kept it from being sent was of the revision before.
        refusals.forget(id)
        return true
      }
    }
    // Noted here, so that the score is not said to be as the place has it.
    if (local?.rev === undefined || rev > local.rev) waiting.set(id, rev)
    const why = refusals.whyOf(...rule)
    if (why) stuck.add(id)
    if (why instanceof NewerContent) newer.push(id)
    else if (why instanceof PlaceLies) wrong.push(id)
    else if (why) untaken ??= { id, why }
    return false
  }

  for (;;) {
    for (const change of listed.changes) {
      const local = locals.get(change.id)
      // What is here as the place has it, and a deletion of a score that is not
      // here, are met without asking.
      const wasMet = local ? local.rev === change.rev : change.deleted
      const isMet = wasMet || (await takeChange(change, local))
      isMetSoFar &&= isMet
      if (!isMetSoFar) continue
      since = change.seq
      // Noted as it is met, so that a sync cut short goes on from here.
      if (!wasMet) await noteIfAble(note({ since, store }))
    }
    const last = listed.changes.at(-1)
    if (!last || listed.changes.length < MOST_CHANGES) break
    listed = await listedAfter(last.seq)
  }
  await noteIfAble(note({ since, store }))

  // The first of the scores that are still to be sent and could not be, as they
  // are.
  let unsendable: Synced['refused']
  // How many wait for the files they name to be stored.
  let held = 0

  // The scores that are still to be sent, but for those that are stuck, those
  // that wait for their files, and those that could not be sent in this sync or
  // a while ago. Once the place has done all it may for a day, that is all.
  async function toSend(): Promise<Local[]> {
    const changed = (await library.list()).filter(
      ({ id, isChanged }) => isChanged && !stuck.has(id),
    )
    const dayOver = refusals.whyOf(ALL_WRITES, today())
    const whyOf = ({ id, ...one }: Local) =>
      dayOver ?? refusals.whyOf(id, asOwned(one))
    const waits = (one: Local) =>
      refusals.isWaiting(one.id, asOwned(one)) ||
      (found.refused.has(one.id) && whyOf(one) !== undefined)
    const [first] = changed.filter(whyOf)
    const why = first && whyOf(first)
    unsendable = why && { id: first.id, why }
    held = changed.filter(({ isHeld }) => isHeld).length
    if (refusals.isWaiting(ALL_WRITES, today())) return []
    return changed.filter((one) => !one.isHeld && !waits(one))
  }

  // What met another device's change in the first round is sent in the
  // second, on the revision it met.
  let unsent = await toSend()
  const rounds = isAsking ? 0 : 2
  for (let round = 1; round <= rounds && unsent.length > 0; round += 1) {
    for (const local of unsent) {
      const { id } = local
      const isMet = await byTheRule(id, asOwned(local), () => send(local))
      if (isMet) waiting.delete(id)
      else found.refused.add(id)
    }
    unsent = await toSend()
  }
  for (const [id, rev] of waiting) {
    await noteIfAble(library.noteWaiting(id, rev))
  }

  const isUnopened = (id: string) => wrong.includes(id) || newer.includes(id)
  const refused = unsendable ?? untaken
  return {
    copies: found.copies,
    waiting: [...waiting.keys()].filter((id) => !isUnopened(id)).length,
    unsent: unsent.length,
    held,
    wrong,
    newer,
    ...(refused && { refused }),
  }
}
