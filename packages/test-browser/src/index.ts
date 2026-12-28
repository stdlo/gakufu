// The browser the browser tests run in: Chromium, or the one `TEST_BROWSER`
// names. Firefox and WebKit are Playwright's own builds of them.

import { chromium, firefox, webkit, type Browser } from 'playwright'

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

// Starts the browser. `CHROMIUM_PATH` names a Chromium other than
// Playwright's own. With `hasMicrophone`, the browser has its own
// microphone for tests, given without asking.
export function launch(
  options: { hasMicrophone?: boolean } = {},
): Promise<Browser> {
  const { hasMicrophone = false } = options
  if (engine === 'chromium') {
    return chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
      args: hasMicrophone
        ? [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
          ]
        : [],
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
