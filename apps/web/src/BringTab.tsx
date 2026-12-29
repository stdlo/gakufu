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
          The browser did not let the code be copied.{' '}
          <a href="send-to-gakufu.bookmarklet.txt" target="_blank">
            Open it as text
          </a>{' '}
          and copy it there.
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
      <summary>Bring a tab straight from its page</summary>
      <p>
        “Send to Gakufu” is a small script for the pages of Ultimate Guitar. It
        runs only on the tab’s page you use it on, and reads what that page
        shows. It sends nothing anywhere but to Gakufu in your own browser.
      </p>

      <h3>With a script manager</h3>
      <ol>
        <li>
          Install one: Tampermonkey, for Chrome, Edge, Firefox, or Safari on a
          computer, and for Firefox or Edge on Android, or Violentmonkey, for
          Chrome, Edge, or Firefox on a computer.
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
          In Chrome or Edge, right-click the manager’s icon, choose “Manage
          extension”, and turn on “Allow User Scripts”, or “Developer mode”
          where there is no such switch.
        </li>
        <li>
          Open the script, and press “Install” in what the manager shows.
          <p className="detail">
            <a href="send-to-gakufu.user.js" target="_blank">
              Install Send to Gakufu
            </a>
          </p>
        </li>
        <li>On a tab’s page, press “Open in Gakufu” at the top.</li>
      </ol>

      <h3>As a bookmark on a computer</h3>
      <ol>
        <li>
          Drag this link to the bookmarks bar, which Ctrl+Shift+B shows, or
          ⌘+Shift+B on a Mac.
          <p className="detail">
            <BookmarkLink />
          </p>
        </li>
        <li>On a tab’s page, press the bookmark.</li>
      </ol>

      <h3>On a phone</h3>
      <p>Each way below starts with this code.</p>
      <CopyCode />

      <h4>iPhone, from the Share button in Safari</h4>
      <ol>
        <li>
          In Settings, under Apps, open Shortcuts, then Advanced, and turn on
          “Allow Running Scripts”. Before iOS 18, Shortcuts is in Settings
          itself.
        </li>
        <li>
          In the Shortcuts app, make a new shortcut and add the action “Run
          JavaScript on Webpage”. Delete the script it has, and paste the code.
        </li>
        <li>
          Name the shortcut “Send to Gakufu”. In its details, turn on “Show in
          Share Sheet”, and have it receive only Safari webpages.
        </li>
        <li>
          On a tab’s page, tap Share, then “Send to Gakufu”, and allow it. If no
          new tab opens, tap “Open in Gakufu” at the foot of the page.
        </li>
      </ol>

      <h4>iPhone, as a bookmark in Safari</h4>
      <ol>
        <li>
          On any page, tap Share, then “Add Bookmark”. Name it “Send to Gakufu”
          and save it.
        </li>
        <li>
          Open your bookmarks, tap Edit, then the bookmark. Delete its address,
          paste the code in its place, and tap Done.
        </li>
        <li>On a tab’s page, open your bookmarks and tap “Send to Gakufu”.</li>
      </ol>

      <h4>Android, as a bookmark in Chrome</h4>
      <ol>
        <li>On any page, tap ⋮, then the star, to bookmark it.</li>
        <li>
          Tap ⋮, then Bookmarks. Find the bookmark, tap the ⋮ beside it, then
          Edit. Name it “Send to Gakufu”, delete its URL, and paste the code in
          its place.
        </li>
        <li>
          On a tab’s page, tap the address bar, type “Send to Gakufu”, and tap
          the bookmark in the list. From the Bookmarks menu it does nothing.
        </li>
      </ol>

      <p>A score from musescore.com: download it there, then “Open a file”.</p>
    </details>
  )
}
