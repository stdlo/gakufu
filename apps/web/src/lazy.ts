// The parts of the app that are fetched when first used, each in files of
// its own, so the library starts without them.

// The editor, with the notation it draws and the music fonts. It is most of
// the app, and the library uses none of it.
export function loadEditing(): Promise<typeof import('./editing.ts')> {
  return import('./editing.ts')
}

// How long a browser with no way to say it is idle is given to show the
// library, in milliseconds.
const SETTLE_MS = 200

// Fetches the editor once the page has nothing else to do, so the first
// score opens without waiting for it. A fetch that fails is tried again
// when a score is opened, which says so if it fails then too.
export function loadEditingWhenIdle(): void {
  const load = () => void loadEditing().catch(() => undefined)
  if ('requestIdleCallback' in window) requestIdleCallback(load)
  else setTimeout(load, SETTLE_MS)
}

// The readers of other programs' files. Most visits open none.
export async function loadReaders(): Promise<typeof import('./readers.ts')> {
  try {
    return await import('./readers.ts')
  } catch {
    throw new Error(
      'What reads files could not be fetched. Check the network, or reload ' +
        'the page, then open it again.',
    )
  }
}

// The guitar's chord shapes, which only a chord sheet that is made into
// strummed chords is given. They are asked of their own file: the package
// whole would bring them to wherever any of it is used.
export async function loadChordShapes(): Promise<
  typeof import('@gakufu/theory/strumShapes').chordShapes
> {
  try {
    return (await import('@gakufu/theory/strumShapes')).chordShapes
  } catch {
    throw new Error(
      'The chord shapes could not be fetched. Check the network, or reload ' +
        'the page, then try again.',
    )
  }
}
