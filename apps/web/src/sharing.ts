// Giving a score to someone as a link that holds it, and opening such a link.
// What makes and reads links is fetched when it is first wanted.

import { LinkError, type Score } from '@gakufu/core'
import { findLike, type Named } from './db.ts'
import { fileName } from './download.ts'
import { loadLinks, NotFetched } from './lazy.ts'

type Links = Awaited<ReturnType<typeof loadLinks>>

let links: Links | undefined

// What makes and reads links, fetched, or why there is no link.
async function fetchLinks(): Promise<Links> {
  try {
    links = await loadLinks()
    return links
  } catch (error) {
    if (!(error instanceof NotFetched)) throw error
    throw new LinkError(error.message, { cause: error })
  }
}

// Fetches what makes links before it is wanted, since a phone shares only
// within the press that asks for it. A fetch that fails is tried again then.
export function prepareToShare(): void {
  fetchLinks().catch(() => undefined)
}

// A score from a link, and the one of the library that it seems to be.
export type Linked = { score: Score; alreadyThere: Named | undefined }

export async function openLink(fragment: string): Promise<Linked> {
  const { scoreFromLink } = links ?? (await fetchLinks())
  const score = scoreFromLink(fragment)
  // A library that can't be read keeps nobody from seeing the score.
  const alreadyThere = await findLike({ score }).catch(() => undefined)
  return { score, alreadyThere }
}

// What came of sharing a score.
export type SharedAs = {
  text: string
  // The link, when it was not handed over and is to be copied by hand.
  link?: string
  // Why there is no link. The score can be sent as a file.
  isRefused?: true
}

// The most characters Discord takes in a message, and Outlook in a link. Of
// Outlook, Microsoft says that an update “increases the URL limit from 2084 to
// 8192 characters”:
// https://support.microsoft.com/en-us/support/known-issues/outlook-error-cannot-send-this-item-when-replying-to-an-email
const LONGEST_FOR_DISCORD = 2000
const LONGEST_FOR_OUTLOOK = 8192

// Who can't open a link to this host, or nothing when anyone can.
function reach(hostname: string): string {
  if (/^(localhost|127\..*|\[::1\])$/.test(hostname)) {
    return ' It opens only on this computer.'
  }
  const isOfNetwork =
    /^(10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.[\d.]+$/.test(hostname) ||
    /^\[f[cde]/.test(hostname) ||
    hostname.endsWith('.local') ||
    // A computer's own name, as a home network has it.
    /^[^.[]+$/.test(hostname)
  return isOfNetwork ? ' It opens only on this network.' : ''
}

// What to know of a link before it is sent: its length, which apps that is too
// long for, and whether it opens anywhere but here.
export function aboutLink(link: string): string {
  const { length } = link
  const refusers =
    length > LONGEST_FOR_OUTLOOK
      ? ' Discord and Outlook do not take one that long.'
      : length > LONGEST_FOR_DISCORD
        ? ' That is too long for a message on Discord.'
        : ''
  return (
    `${length.toLocaleString('en-US')} characters.${refusers}` +
    reach(new URL(link).hostname)
  )
}

// Hands a link that holds the score to the system's share sheet, or where
// there is none copies it. Where the browser allows neither, as it does to a
// page without HTTPS, the link is given to be copied by hand. It resolves with
// nothing when the sheet was closed without a choice. It is called within the
// press that asks for it, and once `prepareToShare` is done it waits for
// nothing: a phone refuses both the sheet and the clipboard later.
export async function shareLink(score: Score): Promise<SharedAs | undefined> {
  let link: string
  try {
    const { scoreToLink } = links ?? (await fetchLinks())
    link = scoreToLink(score, location.origin + location.pathname)
  } catch (error) {
    if (!(error instanceof LinkError)) throw error
    return { text: error.message, isRefused: true }
  }
  const about = aboutLink(link)
  const shared = { title: fileName(score.title), url: link }
  try {
    if ('canShare' in navigator && navigator.canShare(shared)) {
      await navigator.share(shared)
      return { text: `Link shared: ${about}` }
    }
    await navigator.clipboard.writeText(link)
    return { text: `Link copied: ${about}` }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return undefined
    }
    return { text: `Copy this link: ${about}`, link }
  }
}
