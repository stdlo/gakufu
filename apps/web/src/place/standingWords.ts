// Where syncing stands, in words: what is wrong, and what to do.

import {
  AddressError,
  CodeError,
  DeviceError,
  NewerContent,
  OtherProtocol,
  PhraseError,
  PlaceError,
  PlaceLies,
} from '@gakufu/place'
import { NotFetched } from '../lazy.ts'
import { WAITING, type Standing } from '../place.ts'

// When a free server's day ends, midnight UTC, by this device's clock.
function dayEnds(): string {
  const midnight = new Date()
  midnight.setUTCHours(24, 0, 0, 0)
  return midnight.toLocaleTimeString([], { timeStyle: 'short' })
}

const STANDING_WORDS: Record<Standing, string | (() => string)> = {
  asking: 'Syncing.',
  kept: 'Synced.',
  behind: 'Not synced yet. A change waits for the open score.',
  pagesWait: 'Some pages aren’t synced yet. Their row says why.',
  waiting: WAITING,
  down: 'Not synced yet. The server is down. Trying again.',
  noAnswer: () => `The server takes nothing now. It may go on at ${dayEnds()}.`,
  dayOver: () =>
    `The rest is synced at ${dayEnds()}. The server did all it can today.`,
  copied: 'Changed on two devices. Both are kept: delete one.',
  full: 'Not synced. Your room is full: delete some scores.',
  deviceFull: 'This device is full. Empty the trash or remove a book from it.',
  tooLarge: 'Not synced. A score is too large: split it in two.',
  clock: 'Not synced. Set this device’s clock.',
  noNewKeys: 'The server doesn’t know you. Start again with a new invite code.',
  blocked: 'The server has blocked you. Ask who runs it.',
  noFiles: 'The server has no room for files.',
  roomFull: 'Your room is full. Delete a book you don’t need.',
  serverFull: 'The server is full. Ask who runs it.',
  manyFiles: 'A lot was sent today. The rest goes tomorrow.',
  noFile: 'Some pages aren’t on the server yet.',
  wrongInvite: 'No such code. Check each letter.',
  usedInvite: 'This code was used. Used it yourself? Type the words.',
  tooManyTries: 'Too many codes were tried. Wait a minute.',
  noHandover: 'That code is no good now. Show a new one on your synced device.',
  refused: 'The server refused. Ask who runs it.',
  wrong: 'The server gave a wrong answer. Ask who runs it.',
  newer: 'Not synced. Reload for a newer Gakufu.',
  older: 'The server is too old for this Gakufu. Ask who runs it.',
  noWords: 'Passkeys are gone. Options, “Syncing”: check your words.',
  failed: 'Syncing failed. Reload the page.',
}

export function wordsOf(standing: Standing): string {
  const words = STANDING_WORDS[standing]
  return typeof words === 'string' ? words : words()
}

const isNoRoom = (error: unknown) =>
  error instanceof DOMException && error.name === 'QuotaExceededError'

// Where something stands that went wrong, whatever was asked of the server.
export function standingOf(error: unknown): Standing {
  if (error instanceof OtherProtocol) return error.isLater ? 'newer' : 'older'
  if (error instanceof PlaceLies) return 'wrong'
  if (error instanceof NewerContent) return 'newer'
  if (error instanceof DeviceError) return standingOf(error.cause)
  if (isNoRoom(error)) return 'deviceFull'
  if (!(error instanceof PlaceError)) {
    // Not the server's doing: the browser refused to store something, or the
    // fault is ours.
    console.error(error)
    return 'failed'
  }
  const { status, reason } = error
  if (status === undefined) return 'waiting'
  if (reason) return reason
  if (status === 413) return 'tooLarge'
  if (status === 507) return 'full'
  // A fault of the server's own is not its refusal.
  return status >= 500 ? 'down' : 'refused'
}

// Why something was not done that a person pressed for, in words.
export function whyNot(error: unknown): string {
  if (
    error instanceof AddressError ||
    error instanceof CodeError ||
    error instanceof NotFetched ||
    error instanceof PhraseError
  ) {
    return error.message
  }
  const standing = standingOf(error)
  switch (standing) {
    case 'waiting':
      return 'The server wasn’t reached. Check the network.'
    case 'down':
      return 'The server is down. Try again later.'
    case 'failed':
      return `It failed: ${error instanceof Error ? error.name : 'no reason given'}.`
    case 'refused': {
      // A server from before it was asked such a thing knows nothing of it.
      const isUnknown = error instanceof PlaceError && error.status === 404
      return wordsOf(isUnknown ? 'older' : 'refused')
    }
    default:
      return wordsOf(standing)
  }
}

// How syncing stands with one score that it could not bring into step while the
// others are, with its title where that is known.
export function wordsFor(standing: Standing, title?: string): string {
  if (title === undefined) return wordsOf(standing)
  const named = `Not synced: “${title}”.`
  switch (standing) {
    case 'wrong':
      return `${named} The server gave a wrong answer. Ask who runs it.`
    case 'down':
      return `${named} The server fails at it. Trying again.`
    case 'failed':
      return `${named} Reload the page.`
    case 'deviceFull':
      return `No room for “${title}”. ${wordsOf(standing)}`
    default:
      return wordsOf(standing)
  }
}
