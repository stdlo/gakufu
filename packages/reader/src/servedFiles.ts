// homr's files as the app serves them, fetched when a reading starts.

import onnxRuntime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url&no-inline'
import onnxruntime from '../python/onnxruntime/__init__.py?raw'
import readPages from '../python/read_pages.py?raw'
import autocrop from '../homr/homr/autocrop.py?url&no-inline'
import builder from '../homr/homr/music_xml/builder.py?url&no-inline'
import model from '../homr/homr/music_xml/model.py?url&no-inline'
import generator from '../homr/homr/music_xml_generator.py?url&no-inline'
import main from '../homr/homr/main.py?url&no-inline'
import segmentation from '../homr/homr/segmentation/inference_segnet.py?url&no-inline'
import decoder from '../homr/homr/transformer/decoder_inference.py?url&no-inline'
import vocabulary from '../homr/homr/transformer/vocabulary.py?url&no-inline'
import { fetched, fetchedInPieces } from './fetched.ts'
import { HOMR_WHEEL, PYODIDE } from './files.ts'
import type { HomrFiles } from './homr.ts'

// Where the app serves each file of homr that is changed.
const CHANGED = {
  'autocrop.py': autocrop,
  'main.py': main,
  'music_xml_generator.py': generator,
  'music_xml/builder.py': builder,
  'music_xml/model.py': model,
  'segmentation/inference_segnet.py': segmentation,
  'transformer/decoder_inference.py': decoder,
  'transformer/vocabulary.py': vocabulary,
}

// `base` is the address of the app's `reader/`.
export function servedFiles(base: string): HomrFiles {
  return {
    pyodide: { indexURL: base + PYODIDE },
    onnxRuntime,
    wheel: async () => (await fetched(base + HOMR_WHEEL.name)).arrayBuffer(),
    changed: async (file) => (await fetched(CHANGED[file])).text(),
    modules: async () => ({ onnxruntime, readPages }),
    model: ({ name }, onPiece) => fetchedInPieces(base + name, onPiece),
  }
}
