// Why playing in could not start, in plain words.

// Playing in that can't go on, with a message for the owner.
export class PlayInRefused extends Error {}

const NOT_ALLOWED =
  "The browser didn't allow it. Allow it for this site in the browser's " +
  'settings, then press Start again.'

// What each of the browser's own refusals means.
const REASONS: Record<string, string> = {
  NotFoundError: 'No microphone was found.',
  NotAllowedError: NOT_ALLOWED,
  SecurityError: NOT_ALLOWED,
  NotReadableError:
    "The microphone can't be opened: another program may be using it. " +
    'Close that program, then press Start again.',
}

const OTHER_REASON =
  "The browser couldn't open it. Reload the page, then press Start again."

// The message for an error that stopped playing in from starting. One that
// is neither ours nor the browser's refusal is a fault, and is thrown on.
export function reasonFor(error: unknown): string {
  if (error instanceof PlayInRefused) return error.message
  if (error instanceof DOMException) return REASONS[error.name] ?? OTHER_REASON
  throw error
}
