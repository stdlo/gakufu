// Fetches one of the app's own files whole, telling how much has come.
export async function fetched(
  address: string,
  onBytes: (count: number) => void,
): Promise<Uint8Array> {
  const response = await fetch(address)
  if (!response.ok || !response.body) {
    throw new Error(`${address} answered ${response.status}`)
  }
  const pieces: Uint8Array[] = []
  let length = 0
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    pieces.push(value)
    length += value.length
    onBytes(value.length)
  }
  const whole = new Uint8Array(length)
  let filled = 0
  for (const piece of pieces) {
    whole.set(piece, filled)
    filled += piece.length
  }
  return whole
}
