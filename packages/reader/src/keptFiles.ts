// homr's files on this computer, for a program that runs it under Node.

import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { kept, PACKAGES } from './fetchFiles.ts'
import { HOMR_WHEEL, PYODIDE } from './files.ts'
import type { HomrFiles } from './homr.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export const keptFiles: HomrFiles = {
  pyodide: {
    indexURL: fileURLToPath(new URL('pyodide/', PACKAGES)),
    packageCacheDir: kept(PYODIDE),
  },
  onnxRuntime: fileURLToPath(
    new URL('onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', PACKAGES),
  ),
  wheel: async () =>
    new Uint8Array(await readFile(kept(HOMR_WHEEL.name))).buffer,
  changed: (file) => readFile(here(`../homr/homr/${file}`), 'utf8'),
  modules: async () => ({
    onnxruntime: await readFile(
      here('../python/onnxruntime/__init__.py'),
      'utf8',
    ),
    readPages: await readFile(here('../python/read_pages.py'), 'utf8'),
  }),
  async model({ name }, onPiece) {
    for await (const piece of createReadStream(kept(name))) {
      await onPiece(new Uint8Array(piece))
    }
  },
}
