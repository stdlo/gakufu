// The browser the browser tests run in: Chromium, or the one `TEST_BROWSER`
// names. Firefox and WebKit are Playwright's own builds of them.

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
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

// How many times slower `SLOW_CPU` makes the processor of every page: 1
// with nothing set.
function slowdown(): number {
  const times = Number(process.env.SLOW_CPU ?? 1)
  if (!(times >= 1)) {
    throw new Error(`SLOW_CPU is “${process.env.SLOW_CPU}”: it is 1 or more.`)
  }
  return times
}

// Gives every page the browser opens from now on a slower processor, as
// DevTools does. A test that waits for too little then fails nearly every
// time, where on a fast machine it fails once in many runs.
function slowPagesOf(browser: Browser, times: number): void {
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (options) => {
    const context = await newContext(options)
    context.on('page', async (page) => {
      const session = await context.newCDPSession(page)
      await session.send('Emulation.setCPUThrottlingRate', { rate: times })
    })
    return context
  }
}

// Playwright's own Chromium is else a smaller one with no window, which can't
// keep the screen on.
function chosenChromium(): { executablePath: string } | { channel: string } {
  const executablePath = process.env.CHROMIUM_PATH
  return executablePath ? { executablePath } : { channel: 'chromium' }
}

// Starts the browser with its profile in a folder, as a person's own has it.
// What a page stores is then on the disk, where the profile of a new context
// has it in memory.
export function launchIn(folder: string): Promise<BrowserContext> {
  if (engine === 'chromium') {
    return chromium.launchPersistentContext(folder, chosenChromium())
  }
  const browser = engine === 'firefox' ? firefox : webkit
  return browser.launchPersistentContext(folder)
}

// Starts the browser. `CHROMIUM_PATH` names a Chromium other than
// Playwright's own. With `hasMicrophone`, the browser has its own
// microphone for tests, given without asking. WebKit always has one, for
// a page of a context made with `microphoneAllowed`. `SLOW_CPU=6` slows
// the processor of Chromium's pages six times.
export async function launch(
  options: { hasMicrophone?: boolean } = {},
): Promise<Browser> {
  const { hasMicrophone = false } = options
  const times = slowdown()
  if (engine === 'chromium') {
    const browser = await chromium.launch({
      ...chosenChromium(),
      args: hasMicrophone
        ? [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
          ]
        : [],
    })
    if (times > 1) slowPagesOf(browser, times)
    return browser
  }
  if (times > 1) throw new Error('SLOW_CPU slows only Chromium.')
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
