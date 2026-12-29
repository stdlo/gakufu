// homr, the program that reads printed music from a picture of a page,
// running in the page: its own Python under Pyodide, as published but for
// the files in `../homr`, with its models under ONNX Runtime Web.

import { unzipSync } from 'fflate'
import { env } from 'onnxruntime-web/wasm'
import { loadPyodide } from 'pyodide'
import onnxruntime from '../python/onnxruntime/__init__.py?raw'
import readPages from '../python/read_pages.py?raw'
import builder from '../homr/homr/music_xml/builder.py?url&no-inline'
import model from '../homr/homr/music_xml/model.py?url&no-inline'
import generator from '../homr/homr/music_xml_generator.py?url&no-inline'
import main from '../homr/homr/main.py?url&no-inline'
import decoder from '../homr/homr/transformer/decoder_inference.py?url&no-inline'
import vocabulary from '../homr/homr/transformer/vocabulary.py?url&no-inline'
import { fetched } from './fetched.ts'
import { HOMR_WHEEL, MODELS, PYODIDE, PYTHON_PACKAGES } from './files.ts'
import type { PageReading } from './layout.ts'
import { pageModels } from './models.ts'

// The files of homr that are changed, by their place in homr's package, and
// where the app serves each.
const CHANGED = {
  'main.py': main,
  'music_xml_generator.py': generator,
  'music_xml/builder.py': builder,
  'music_xml/model.py': model,
  'transformer/decoder_inference.py': decoder,
  'transformer/vocabulary.py': vocabulary,
}

// Where this code's own modules are, in Python's file system.
const MODULES = '/reader'
const PAGES = '/pages'

export type Homr = {
  // Reads the next page of a score from its picture, a PNG or JPEG file.
  // Gives what homr says of the page beside its score, or undefined when
  // the page has no music.
  readPage: (
    picture: Uint8Array,
    kind: 'png' | 'jpg',
  ) => Promise<PageReading | undefined>
  // The pages read, as one score in MusicXML.
  score: () => string
}

export type HomrProgress = {
  // How much of homr and its models has come, from 0 to 1.
  onFetched: (share: number) => void
  // A staff of the page being read has been read.
  onStaff: () => void
}

// Starts homr from the app's files at `base`, the address of `reader/`.
export async function startHomr(
  base: string,
  progress: HomrProgress,
): Promise<Homr> {
  const counted = [HOMR_WHEEL, ...MODELS].reduce(
    (sum, file) => sum + file.bytes,
    0,
  )
  let come = 0
  const counting = (address: string) =>
    fetched(base + address, (bytes) => {
      come += bytes
      progress.onFetched(Math.min(1, come / counted))
    })

  // Each model as homr names it: the one file of its zip.
  const models = new Map(
    MODELS.map(({ name }) => [
      name.slice(name.lastIndexOf('/') + 1).replace(/\.zip$/, '.onnx'),
      counting(name).then((zip) => Object.values(unzipSync(zip))[0]),
    ]),
  )
  const wheel = counting(HOMR_WHEEL.name)
  const changed = Object.entries(CHANGED).map(
    async ([file, address]) =>
      [file, await fetched(address, () => undefined)] as const,
  )
  // A fetch that fails is reported where it is awaited, not here.
  for (const fetching of [wheel, ...models.values(), ...changed]) {
    fetching.catch(() => undefined)
  }

  // GitHub Pages sends no headers that would let a page share memory
  // between threads, so the models run on one.
  env.wasm.numThreads = 1
  const page = pageModels(
    async (name) => {
      const model = await models.get(name)
      if (!model) throw new Error(`homr has no model ${name}`)
      return model
    },
    (name) => {
      // The encoder runs once for every staff.
      if (name.startsWith('encoder_')) progress.onStaff()
    },
  )

  const pyodide = await loadPyodide({
    indexURL: base + PYODIDE,
    packages: PYTHON_PACKAGES,
    // homr tells its steps on these, which nobody reads here.
    stdout: () => undefined,
    stderr: () => undefined,
  })
  pyodide.unpackArchive(await wheel, 'wheel')
  const homr: string = pyodide.runPython(
    'from importlib.util import find_spec\n' +
      'find_spec("homr").submodule_search_locations[0]',
  )
  for (const [file, source] of await Promise.all(changed)) {
    pyodide.FS.writeFile(`${homr}/${file}`, source)
  }
  // Every model is started before anything is read, so one that can't be
  // fetched is known of while fetching is what the page shows.
  await Promise.all([...models.keys()].map(page.open))
  models.clear()
  pyodide.registerJsModule('page_models', page)
  pyodide.FS.mkdirTree(`${MODULES}/onnxruntime`)
  pyodide.FS.writeFile(`${MODULES}/onnxruntime/__init__.py`, onnxruntime)
  pyodide.FS.writeFile(`${MODULES}/read_pages.py`, readPages)
  pyodide.FS.mkdirTree(PAGES)
  pyodide.runPython(`import sys; sys.path.insert(0, "${MODULES}")`)
  const python = pyodide.pyimport('read_pages')

  let pages = 0
  return {
    async readPage(picture, kind) {
      pages += 1
      const path = `${PAGES}/${pages}.${kind}`
      pyodide.FS.writeFile(path, picture)
      // The models answer later, so Python is called in the way that lets
      // it wait for them.
      const reading: string | undefined =
        await python.read_page.callPromising(path)
      return reading === undefined ? undefined : JSON.parse(reading)
    },
    score: () => python.score(),
  }
}
