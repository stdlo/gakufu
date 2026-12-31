// Where a place keeps the bytes of files, which each runtime gives it in its
// own way: a bucket on Cloudflare, and a folder for the Node program.

export type FileStore = {
  // Stores what comes under a key, in the place of what was there. It throws,
  // and stores nothing, where that is not `bytes` long or its SHA-256, in
  // hex, is another.
  put(
    key: string,
    body: ReadableStream<Uint8Array<ArrayBuffer>>,
    bytes: number,
    sha256: string,
  ): Promise<void>
  get(key: string): Promise<ReadableStream<Uint8Array<ArrayBuffer>> | undefined>
  // Whether something is stored under a key.
  has(key: string): Promise<boolean>
  // Takes away what is stored under the keys. One with nothing under it does
  // no harm.
  delete(keys: string[]): Promise<void>
}
