// The browser the browser tests run in: Chromium, or the one `TEST_BROWSER`
// names. Firefox and WebKit are Playwright's own builds of them.

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContextOptions,
} from 'playwright'

const ENGINES = ['chromium', 'firefox', 'webkit'] as const
export type Engine = (typeof ENGINES)[number]

function chosenEngine(): Engine {
  const name = process.env.TEST_BROWSER ?? 'chromium'
  const engine = ENGINES.find((known) => known === name)
  if (!engine) {
    throw new Error(
      `TEST_BROWSER is “${name}”: it is chromium, firefox, or webkit.`,
    )
  }
  return engine
}

export const engine = chosenEngine()

// The options of a test that some of the browsers can't run, with why:
// the test is skipped in those, and says so.
export function skippedIn(
  browsers: Engine[],
  reason: string,
): { skip: string | false } {
  return { skip: browsers.includes(engine) && reason }
}

// The options of a test that needs what only Chromium gives a test, with
// what that is.
export function chromiumOnly(reason: string): { skip: string | false } {
  return skippedIn(['firefox', 'webkit'], reason)
}

// Starts the browser. `CHROMIUM_PATH` names a Chromium other than
// Playwright's own. With `hasMicrophone`, the browser has its own
// microphone for tests, given without asking. WebKit always has one, for
// a page of a context made with `microphoneAllowed`.
export function launch(
  options: { hasMicrophone?: boolean } = {},
): Promise<Browser> {
  const { hasMicrophone = false } = options
  if (engine === 'chromium') {
    const executablePath = process.env.CHROMIUM_PATH
    return chromium.launch({
      // Playwright's own is else a smaller one with no window, which can't
      // keep the screen on.
      ...(executablePath ? { executablePath } : { channel: 'chromium' }),
      args: [
        // Letters are as wide as their font says, whatever the system would
        // round them to.
        '--font-render-hinting=none',
        ...(hasMicrophone
          ? [
              '--use-fake-device-for-media-stream',
              '--use-fake-ui-for-media-stream',
            ]
          : []),
      ],
    })
  }
  if (engine === 'firefox') {
    return firefox.launch({
      firefoxUserPrefs: hasMicrophone
        ? {
            'media.navigator.streams.fake': true,
            'media.navigator.permission.disabled': true,
          }
        : {},
    })
  }
  return webkit.launch()
}

// What a context is made with for its pages to be given the browser's
// microphone for tests. Only WebKit needs to be told, and Firefox refuses
// to be.
export const microphoneAllowed: BrowserContextOptions =
  engine === 'webkit' ? { permissions: ['microphone'] } : {}

// What a context is granted for a test to read what its page copied.
// WebKit knows no permission to copy, and Firefox none for either: its
// pages read what they copied themselves without one.
export const clipboardPermissions: string[] = {
  chromium: ['clipboard-read', 'clipboard-write'],
  firefox: [],
  webkit: ['clipboard-read'],
}[engine]
