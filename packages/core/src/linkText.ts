// Telling a link that holds a score from other addresses, and what a chat or
// a mail program did to it from the link itself. The rest of what a link
// needs is in `link.ts`, which the app fetches when there is a link to make
// or to open.

// Thrown when a score can't be put in a link, or when what a link holds can't
// be read. Its message is for the person with the score or the link.
export class LinkError extends Error {}

// The longest address made with a score in it, in characters, and so the most
// of one that is read.
export const LONGEST_LINK = 32_000

export const LINK_START = '/shared/'

// A link's fragment as it was made, whatever it was sent through. Its slashes
// or dashes may have been percent-encoded. It may have spaces, soft line
// breaks, or characters with no width in it, or the punctuation of the
// sentence it stood in after it, none of which a link has. And what follows a
// `?` or a `&` was added to it, to track who opens it.
export function linkText(fragment: string): string {
  const [link = ''] = fragment
    .replaceAll(/%([\da-f]{2})/gi, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    )
    .split(/[?&]/, 1)
  return link.replaceAll(/[^\w/-]/g, '')
}

// Whether an address's fragment is a score's, whole or not.
export function isScoreLink(fragment: string): boolean {
  return linkText(fragment).startsWith(LINK_START)
}
