// The fonts that are fetched when they are first wanted: a look's own, and that
// of the words of a song.

// How long a font is waited for. After that its words are in the system's face,
// until the font is there.
const FONT_WAIT = 1500

// Fetches fonts, each as CSS names it, so that their words are seldom shown
// first in another face. One that can't be fetched leaves them in the system's.
export async function loadFonts(faces: string[]): Promise<void> {
  await Promise.race([
    Promise.all(faces.map((face) => document.fonts.load(face))).catch(
      () => undefined,
    ),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT)),
  ])
}

// Asks for every font the page has fetched again once the service worker
// answers for the page, which keeps what it is asked for. One fetched before
// that, on a first visit, was not kept, and would be missing with no network.
export async function keepFonts(): Promise<void> {
  await document.fonts.ready
  for (const { name } of performance.getEntriesByType('resource')) {
    if (name.endsWith('.woff2')) void fetch(name).catch(() => undefined)
  }
}
