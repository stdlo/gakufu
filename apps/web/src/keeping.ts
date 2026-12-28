// Whether the browser keeps the library until it is told to delete it. By
// default it may clear it by itself: any browser when it runs out of room,
// and Safari when Gakufu is not opened for seven days of using Safari.

// A browser may put the question to the user, so it is asked once a visit.
let hasAsked = false

// Asks the browser to keep the library. It is asked over HTTPS or on
// localhost only: elsewhere a browser has nothing to ask.
export async function askToKeep(): Promise<void> {
  if (hasAsked || !('storage' in navigator)) return
  hasAsked = true
  await navigator.storage.persist()
}

export async function isKept(): Promise<boolean> {
  return 'storage' in navigator && (await navigator.storage.persisted())
}
