// Thrown when one of the app's own files did not come, or not whole. Anything
// else that breaks, as for want of memory, is another error.
export class NotFetched extends Error {}

// What comes of a promise that only the network is likely to break.
export async function orNotFetched<T>(coming: Promise<T>): Promise<T> {
  try {
    return await coming
  } catch (error) {
    if (error instanceof NotFetched) throw error
    throw new NotFetched('A file did not come', { cause: error })
  }
}

// Fetches one of the app's own files.
export async function fetched(address: string): Promise<Response> {
  const response = await orNotFetched(fetch(address))
  if (!response.ok) {
    throw new NotFetched(`${address} answered ${response.status}`)
  }
  return response
}

// Fetches one of the app's own files and gives each piece of it as it comes,
// for a file too large to be held whole.
export async function fetchedInPieces(
  address: string,
  onPiece: (piece: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<void> {
  const { body } = await fetched(address)
  if (!body) throw new NotFetched(`${address} answered with nothing`)
  const reader = body.getReader()
  for (;;) {
    const { done, value } = await orNotFetched(reader.read())
    if (done) return
    await onPiece(value)
  }
}
