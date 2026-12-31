// homr, the program that reads printed music from a picture of a page,
// as it runs in the page and under Node: its own Python under Pyodide, as
// published but for the files in `../homr`, with its models under ONNX
// Runtime Web.

import { loadPyodide } from 'pyodide'
import { orNotFetched } from './fetched.ts'
import {
  FINDING_MODELS,
  HOMR,
  type Model,
  PYTHON_PACKAGES,
  READING_MODELS,
} from './files.ts'
import type { PageReading } from './layout.ts'
import { openModel, pageModels } from './models.ts'
import { type Session, startOnnxRuntime } from './onnxRuntime.ts'

// The files of homr that are changed, by their place in homr's package.
export const CHANGED = [
  'autocrop.py',
  'main.py',
  'music_xml_generator.py',
  'music_xml/builder.py',
  'music_xml/model.py',
  'segmentation/inference_segnet.py',
  'transformer/decoder_inference.py',
  'transformer/vocabulary.py',
] as const

// Where homr's files are taken from: the app's own server in a browser, and
// this computer's disk under Node.
export type HomrFiles = {
  // Where Pyodide finds itself, and its packages where they are elsewhere.
  pyodide: { indexURL: string; packageCacheDir?: string }
  // The address of ONNX Runtime's WebAssembly.
  onnxRuntime: string
  wheel: () => Promise<ArrayBuffer>
  // The text of each changed file, and of this code's own modules.
  changed: (file: (typeof CHANGED)[number]) => Promise<string>
  modules: () => Promise<{ onnxruntime: string; readPages: string }>
  // Gives each piece of a model's zip as it comes.
  model: (
    model: Model,
    onPiece: (piece: Uint8Array<ArrayBuffer>) => Promise<void>,
  ) => Promise<void>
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

export async function startHomr(
  files: HomrFiles,
  progress: HomrProgress,
): Promise<Homr> {
  const fetching = {
    runtime: orNotFetched(startOnnxRuntime(files.onnxRuntime)),
    wheel: orNotFetched(files.wheel()),
    modules: orNotFetched(files.modules()),
    changed: Promise.all(
      CHANGED.map(
        async (file) =>
          [file, await orNotFetched(files.changed(file))] as const,
      ),
    ),
  }
  // One that fails is reported where it is awaited, not here.
  for (const fetch of Object.values(fetching)) fetch.catch(() => undefined)

  const pyodide = await orNotFetched(
    loadPyodide({
      ...files.pyodide,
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
  const open = async (models: Model[]) => {
    for (const model of models) {
      const { name, unzipped } = model
      const comes = (
        onPiece: (piece: Uint8Array<ArrayBuffer>) => Promise<void>,
      ) =>
        files.model(model, async (piece) => {
          onBytes(piece.length)
          await onPiece(piece)
        })
      const session = await openModel(runtime, comes, unzipped)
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
  const { onnxruntime, readPages } = await fetching.modules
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
