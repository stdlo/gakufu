// homr, the program that reads printed music from a picture of a page,
// running in the page: its own Python under Pyodide, as published but for
// the files in `../homr`, with its models under ONNX Runtime Web.

import onnxRuntimeWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url&no-inline'
import { loadPyodide } from 'pyodide'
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
import { fetched, orNotFetched } from './fetched.ts'
import {
  FINDING_MODELS,
  HOMR,
  HOMR_WHEEL,
  type Model,
  PYODIDE,
  PYTHON_PACKAGES,
  READING_MODELS,
} from './files.ts'
import type { PageReading } from './layout.ts'
import { openModel, pageModels } from './models.ts'
import { type Session, startOnnxRuntime } from './onnxRuntime.ts'

// The files of homr that are changed, by their place in homr's package, and
// where the app serves each.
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

// Where this code's own modules are, in Python's file system.
const MODULES = '/reader'
const PAGES = '/pages'

export type Homr = {
  // Finds the staves of the next page from its picture, a PNG or JPEG file,
  // and says whether it has any.
  findStaves: (picture: Uint8Array, kind: 'png' | 'jpg') => boolean
  // Changes the model that finds staves for those that read them, once the
  // staves of every page are found: a phone has no room for all of them.
  startReading: () => Promise<void>
  // Reads the next page that has staves, and gives what homr says of it beside
  // its score.
  readPage: () => PageReading
  // The pages read since this was last asked for, as one score in MusicXML,
  // whose parts of one staff are for what is named, if anything is.
  takeScore: (oneStaffPart?: string) => string
}

export type HomrProgress = {
  // How much of the models has been fetched, from 0 to 1.
  onFetched: (share: number) => void
  // A staff of the page being read has been read.
  onStaff: () => void
}

const MODELS_BYTES = [...FINDING_MODELS, ...READING_MODELS].reduce(
  (sum, { bytes }) => sum + bytes,
  0,
)

// Starts homr from the app's files at `base`, the address of `reader/`.
export async function startHomr(
  base: string,
  progress: HomrProgress,
): Promise<Homr> {
  const fetching = {
    runtime: orNotFetched(startOnnxRuntime(onnxRuntimeWasm)),
    wheel: orNotFetched(
      fetched(base + HOMR_WHEEL.name).then((file) => file.arrayBuffer()),
    ),
    changed: Promise.all(
      Object.entries(CHANGED).map(async ([file, address]) => {
        const response = await fetched(address)
        const source = await orNotFetched(response.text())
        return [file, source] as const
      }),
    ),
  }
  // One that fails is reported where it is awaited, not here.
  for (const fetch of Object.values(fetching)) fetch.catch(() => undefined)

  const pyodide = await orNotFetched(
    loadPyodide({
      indexURL: base + PYODIDE,
      packages: PYTHON_PACKAGES,
      // homr tells its steps on these, which nobody reads here.
      stdout: () => undefined,
      stderr: () => undefined,
    }),
  )
  pyodide.unpackArchive(await fetching.wheel, 'wheel')
  const homr: string = pyodide.runPython(
    'from importlib.util import find_spec\n' +
      'find_spec("homr").submodule_search_locations[0]',
  )
  for (const [file, source] of await fetching.changed) {
    pyodide.FS.writeFile(`${homr}/${file}`, source)
  }
  const runtime = await fetching.runtime
  // The models that are open, each as homr names it: the one file of its zip.
  const opened = new Map<string, Session>()
  let come = 0
  const onBytes = (count: number) => {
    come += count
    progress.onFetched(come / MODELS_BYTES)
  }
  // One after another: each needs its own size again while it is opened.
  const open = async (files: Model[]) => {
    for (const { name, unzipped } of files) {
      const session = await openModel(runtime, base + name, unzipped, onBytes)
      opened.set(name.slice(HOMR.length).replace(/\.zip$/, '.onnx'), session)
    }
  }
  await open(FINDING_MODELS)
  const models = pageModels(runtime, opened, (name) => {
    // The encoder runs once for every staff.
    if (name.startsWith('encoder_')) progress.onStaff()
  })
  pyodide.registerJsModule('page_models', models)
  pyodide.FS.mkdirTree(`${MODULES}/onnxruntime`)
  pyodide.FS.writeFile(`${MODULES}/onnxruntime/__init__.py`, onnxruntime)
  pyodide.FS.writeFile(`${MODULES}/read_pages.py`, readPages)
  pyodide.FS.mkdirTree(PAGES)
  pyodide.runPython(`import sys; sys.path.insert(0, "${MODULES}")`)
  const python = pyodide.pyimport('read_pages')

  let pages = 0
  return {
    findStaves(picture, kind) {
      pages += 1
      const path = `${PAGES}/${pages}.${kind}`
      pyodide.FS.writeFile(path, picture)
      return python.find_staves(path)
    },
    async startReading() {
      python.staves_found()
      await open(READING_MODELS)
    },
    readPage() {
      return JSON.parse(python.read_page())
    },
    takeScore: (oneStaffPart) => python.take_score(oneStaffPart),
  }
}
