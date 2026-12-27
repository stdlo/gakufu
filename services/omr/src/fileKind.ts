// What an uploaded file is, by its first bytes. The value is the file name
// extension the engine tells it by.
export type FileKind = 'pdf' | 'png' | 'jpg' | 'tif'

const SIGNATURES: [kind: FileKind, bytes: number[]][] = [
  ['pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['jpg', [0xff, 0xd8, 0xff]],
  ['tif', [0x49, 0x49, 0x2a, 0x00]],
  ['tif', [0x4d, 0x4d, 0x00, 0x2a]],
]

export function fileKind(content: Uint8Array): FileKind | undefined {
  return SIGNATURES.find(([, bytes]) =>
    bytes.every((byte, index) => content[index] === byte),
  )?.[0]
}
