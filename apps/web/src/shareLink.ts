// Giving a score to someone as a link that holds it.

import { scoreToLink, type Score } from '@gakufu/core'
import { fileName } from './download.ts'

// The longest link made, in characters. Chrome opens addresses of up to 2 MB
// and Firefox of 1 MB, and Safari documents no limit, but Chrome shows no more
// of one than 32 kB, and Slack cuts a message off after 40,000 characters.
const LONGEST_LINK = 32_000
// The most characters Discord takes in a message, and Outlook in a link.
const LONGEST_FOR_DISCORD = 2000
const LONGEST_FOR_OUTLOOK = 8192

// Thrown when a score can't be given as a link. Its message is for whoever
// shares the score, who can save a copy instead.
export class LinkError extends Error {}

function lengthNotice(length: number): string {
  if (length > LONGEST_FOR_OUTLOOK) {
    return ' Discord and Outlook may refuse it or cut it short.'
  }
  if (length > LONGEST_FOR_DISCORD) {
    return ' That is too long for a message on Discord.'
  }
  return ''
}

// Hands a link that holds the score to the system's share sheet, or where
// there is none copies it. It resolves with what was done, or with nothing
// when the sheet was closed without a choice. It is called within the press
// that asks for it, and waits for nothing before it shares: a phone refuses
// both the sheet and the clipboard later.
export async function shareLink(score: Score): Promise<string | undefined> {
  const { origin, pathname } = location
  const url = origin + pathname + scoreToLink(score)
  const size = `${url.length.toLocaleString('en-US')} characters`
  if (url.length > LONGEST_LINK) {
    throw new LinkError(
      `This score is too long for a link: it would be ${size}, and ` +
        `${LONGEST_LINK.toLocaleString('en-US')} is the most that arrives ` +
        'whole. Save a copy and send the file instead.',
    )
  }
  const shared = { title: fileName(score.title), url }
  if ('canShare' in navigator && navigator.canShare(shared)) {
    try {
      await navigator.share(shared)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return undefined
      }
      throw new LinkError(
        'The link could not be shared. Save a copy and send the file instead.',
        { cause: error },
      )
    }
    return `Link shared: ${size}.${lengthNotice(url.length)}`
  }
  try {
    await navigator.clipboard.writeText(url)
  } catch (error) {
    // The browser refuses, or has no clipboard to give a page without HTTPS.
    throw new LinkError(
      'The browser did not let the link be copied. Save a copy and send the ' +
        'file instead.',
      { cause: error },
    )
  }
  return `Link copied: ${size}.${lengthNotice(url.length)}`
}
