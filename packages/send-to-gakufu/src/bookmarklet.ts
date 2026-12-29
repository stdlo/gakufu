// Run on the page that is open when the bookmark is pressed, or by a shortcut
// from an iPhone's share sheet.

import { send } from './send.ts'

// The Shortcuts app gives a script this function, and waits until it is called.
// https://support.apple.com/guide/shortcuts/apdb71a01d93/ios
declare const completion: (() => void) | undefined

void send().finally(() => {
  if (typeof completion === 'function') completion()
})
