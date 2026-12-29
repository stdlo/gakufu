import { useState } from 'react'
import bookmarklet from 'virtual:bookmarklet'

// Copies the bookmark's address, and says whether it was copied.
function CopyCode() {
  const [note, setNote] = useState<'copied' | 'refused'>()

  async function copy() {
    try {
      await navigator.clipboard.writeText(bookmarklet)
      setNote('copied')
    } catch {
      setNote('refused')
    }
  }

  return (
    <>
      <button type="button" className="aside" onClick={() => void copy()}>
        Copy the bookmark’s code
      </button>
      {note === 'copied' && <p role="status">The code is copied.</p>}
      {note === 'refused' && (
        <p className="problem" role="alert">
          Not copied: the browser refused.{' '}
          <a href="send-to-gakufu.bookmarklet.txt" target="_blank">
            Open it as text
          </a>
          .
        </p>
      )}
    </>
  )
}

// The bookmark as a link to drag. React refuses to write such an address, so
// it is set on the link itself. A press on it here has no tab to take.
function BookmarkLink() {
  return (
    <a
      ref={(link) => link?.setAttribute('href', bookmarklet)}
      onClick={(event) => event.preventDefault()}
    >
      Send to Gakufu
    </a>
  )
}

// How to have a tab's own page hand the tab to Gakufu, in each browser.
export function BringTab() {
  return (
    <details className="how-to">
      <summary>Bring a tab from its page</summary>
      <p>A script for Ultimate Guitar. It sends only to this browser.</p>

      <h3>With a script manager</h3>
      <ol>
        <li>
          Install Tampermonkey, or on a computer Violentmonkey.
          <p className="detail">
            <a href="https://www.tampermonkey.net" target="_blank">
              Get Tampermonkey
            </a>
            <a href="https://violentmonkey.github.io/get-it/" target="_blank">
              Get Violentmonkey
            </a>
          </p>
        </li>
        <li>
          In Chrome or Edge: right-click its icon, “Manage extension”, and turn
          on “Allow User Scripts” or “Developer mode”.
        </li>
        <li>
          Open the script and press “Install”.
          <p className="detail">
            <a href="send-to-gakufu.user.js" target="_blank">
              Install Send to Gakufu
            </a>
          </p>
        </li>
        <li>On a tab’s page, press “Open in Gakufu”.</li>
      </ol>

      <h3>As a bookmark on a computer</h3>
      <ol>
        <li>
          Drag this link to the bookmarks bar. Ctrl+Shift+B shows the bar,
          ⌘+Shift+B on a Mac.
          <p className="detail">
            <BookmarkLink />
          </p>
        </li>
        <li>On a tab’s page, press the bookmark.</li>
      </ol>

      <h3>On a phone</h3>
      <p>Each way starts with this code.</p>
      <CopyCode />

      <h4>iPhone: Share in Safari</h4>
      <ol>
        <li>
          Settings, Apps, Shortcuts, Advanced: turn on “Allow Running Scripts”.
          Before iOS 18, Shortcuts is in Settings itself.
        </li>
        <li>
          In Shortcuts, make a shortcut with the action “Run JavaScript on
          Webpage”. Paste the code over its script.
        </li>
        <li>
          Name it “Send to Gakufu”. In its details, turn on “Show in Share
          Sheet”, for Safari webpages only.
        </li>
        <li>
          On a tab’s page, tap Share, “Send to Gakufu”, and allow it. No new
          tab? Tap “Open in Gakufu” at the foot.
        </li>
      </ol>

      <h4>iPhone: a Safari bookmark</h4>
      <ol>
        <li>
          On any page, tap Share, “Add Bookmark”. Name it “Send to Gakufu”.
        </li>
        <li>
          In your bookmarks, tap Edit, then the bookmark. Paste the code over
          its address. Tap Done.
        </li>
        <li>On a tab’s page, open your bookmarks and tap “Send to Gakufu”.</li>
      </ol>

      <h4>Android: a Chrome bookmark</h4>
      <ol>
        <li>On any page, tap ⋮, then the star.</li>
        <li>
          Tap ⋮, Bookmarks, the ⋮ beside the bookmark, Edit. Name it “Send to
          Gakufu”. Paste the code over its URL.
        </li>
        <li>
          On a tab’s page, type “Send to Gakufu” in the address bar and tap the
          bookmark. The Bookmarks menu won’t run it.
        </li>
      </ol>
    </details>
  )
}
