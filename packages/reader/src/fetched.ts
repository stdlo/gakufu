// Fetches one of the app's own files.
export async function fetched(address: string): Promise<Response> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`${address} answered ${response.status}`)
  return response
}

// Fetches one of the app's own files and gives each piece of it as it comes,
// for a file too large to be held whole.
export async function fetchedInPieces(
  address: string,
  onPiece: (piece: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<void> {
  const { body } = await fetched(address)
  if (!body) throw new Error(`${address} answered with nothing`)
  const reader = body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    await onPiece(value)
  }
}
