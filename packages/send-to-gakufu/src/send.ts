// Takes the sheet from the page and opens it in Gakufu.

import { sheetFragment, type SheetOnPage } from '@gakufu/core/sheetFragment'
import { GAKUFU } from './metadata.ts'
import { say } from './onPage.ts'
import { NoSheetError, sheetIn } from './page.ts'

// The browser's own compressor, or nothing in one older than Chrome and Edge
// 103, Firefox 113, and Safari 16.4.
function newCompressor(): CompressionStream | undefined {
  try {
    return new CompressionStream('deflate-raw')
  } catch {
    return undefined
  }
}

async function addressFor(
  sheet: SheetOnPage,
  compressor: CompressionStream,
): Promise<string> {
  const compressed = new Blob([JSON.stringify(sheet)])
    .stream()
    .pipeThrough(compressor)
  const bytes = await new Response(compressed).arrayBuffer()
  return GAKUFU + sheetFragment(new Uint8Array(bytes))
}

// A link that does not tell Gakufu's server which page it was followed from.
function linkIn(page: Document, address: string): HTMLAnchorElement {
  const link = page.createElement('a')
  link.href = address
  link.rel = 'noreferrer'
  link.textContent = 'Open in Gakufu'
  return link
}

function sheetOnPage(): SheetOnPage | undefined {
  const store = document.querySelector('.js-store')
  try {
    return sheetIn(
      store?.getAttribute('data-content') ?? undefined,
      location.pathname,
    )
  } catch (error) {
    if (!(error instanceof NoSheetError)) throw error
    say(error.message)
    return undefined
  }
}

export async function send(): Promise<void> {
  const sheet = sheetOnPage()
  if (!sheet) return
  const compressor = newCompressor()
  if (!compressor) {
    say(
      'This browser is too old to send a tab. Update it, or copy the tab’s ' +
        'text and paste it in Gakufu.',
    )
    return
  }
  // A browser lets a new tab open only right at the press, so it is opened
  // before there is an address for it.
  const tab = window.open('')
  let address: string
  try {
    address = await addressFor(sheet, compressor)
  } catch {
    tab?.close()
    say(
      'The tab couldn’t be made ready to send. Copy its text and paste it in ' +
        'Gakufu.',
    )
    return
  }
  if (!tab) {
    const link = linkIn(document, address)
    link.target = '_blank'
    say('The tab is ready.', link)
    return
  }
  tab.opener = null
  const link = linkIn(tab.document, address)
  tab.document.body.append(link)
  link.click()
}
