import { createHash } from 'node:crypto'
import {
  createReadStream,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, join, parse, resolve, sep } from 'node:path'
import { sampledSounds } from '@gakufu/playback/build'
import { readerFiles } from '@gakufu/reader/fetch'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { changelogList } from './changelogList.ts'
import { sendToGakufu } from './sendToGakufu.ts'

const WORKER = 'sw.js'
// Where the build puts what is fetched when it is first used: in the
// folder itself what only the transcriber needs, which is its worker, the
// model, and the model's runtime, in a folder for each sampled sound its
// recordings, and in one of its own each file that is used by itself, as what
// reads soundfonts is.
const LATER = 'later/'
// Where it puts what only reading a PDF or a photo needs, fetched when one
// is first read: far more than the rest of the app together.
const READER = 'reader/'
// The reader's worker, and the one that draws pages for it.
const READER_WORKERS = ['readPages.worker', 'drawPages.worker']
// The worker that draws the pages of books, and the one pdf.js starts from
// inside that, and from inside the reader's. They have a folder of their own
// among what is fetched later: once a book is in the library, a newer version
// brings its own with it, so that the book still opens with no network.
const PAGES = `${LATER}pages/`
const PAGES_WORKERS = ['pages.worker', 'pdf.worker']
// The worker that hears a tune whistled into Record is small, and is there with
// no network as the tools themselves are.
const TOOLS_WORKER = 'hear.worker'

function isOfReader(asset: string): boolean {
  return asset.startsWith('ort-') || asset.endsWith('.py')
}

// What reads soundfonts, fetched when a sound of one is first wanted.
const SOUNDFONTS = 'soundfonts'

// The licences of what the app is made with, fetched when they are opened.
const LICENCES = 'licences.txt'
// The pictures of the app that a device takes when it is installed, and an
// older Safari's for a tab. No page draws them.
const ICONS = 'icons/'

function folderOfWorker(name: string): string {
  if (PAGES_WORKERS.includes(name)) return PAGES
  if (name === TOOLS_WORKER) return 'assets/'
  return READER_WORKERS.includes(name) ? READER : LATER
}

// Where the build puts a file that the app's own code or stylesheets name.
// A look's font, one of a song's, and the list of what changed are each used by
// themselves, so each has its own folder among what is fetched later.
function folderOf(sources: string[]): string {
  const alone = sources.find(
    (source) =>
      /src\/(?:looks|song)\/fonts\//.test(source) ||
      source.endsWith('CHANGELOG.md'),
  )
  return alone ? `${LATER}${parse(alone).name.toLowerCase()}/` : 'assets/'
}

// What keeps scores at a place, with the package that draws and reads the
// codes its devices show, is fetched once a place is chosen, or its panel
// opened, and by nobody else.
function isOfPlace(module: string): boolean {
  return ['/src/place/', '/packages/place/', '/node_modules/qr/'].some((part) =>
    module.includes(part),
  )
}

// What the build is called: GitHub's workflow names the commit it builds.
const BUILD = process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'

function isFetchedLater(file: string): boolean {
  return file.startsWith(LATER) || file.startsWith(READER)
}

// Writes the service worker into the finished build, with the list of
// the build's files to keep for offline use and a name made from the
// build's own and their contents, so an installed app fetches them again
// whenever any of them has changed: the page and the icon as much as the
// scripts. The files fetched later, the reader's among them, are listed
// apart, to be kept once they have been used.
function serviceWorker(): Plugin {
  let outDir = ''
  return {
    name: 'gakufu-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const built = readdirSync(outDir, { recursive: true, encoding: 'utf8' })
        .map((file) => file.split(sep).join('/'))
        .filter((file) => file !== WORKER)
        .filter((file) => statSync(join(outDir, file)).isFile())
        .toSorted()
      const hash = createHash('sha256')
      for (const file of built) {
        hash.update(file).update(readFileSync(join(outDir, file)))
      }
      const files = built
        .filter(
          (file) =>
            !isFetchedLater(file) &&
            !file.startsWith(ICONS) &&
            file !== LICENCES,
        )
        .map((file) => (file === 'index.html' ? './' : file))
      const later = built.filter(isFetchedLater)
      const worker = readFileSync(
        new URL('./serviceWorker.js', import.meta.url),
        'utf8',
      )
      writeFileSync(
        join(outDir, WORKER),
        `const VERSION = ${JSON.stringify(`gakufu-${BUILD}-${hash.digest('hex').slice(0, 12)}`)}\n` +
          `const FILES = ${JSON.stringify(files)}\n` +
          `const LATER = ${JSON.stringify(later)}\n` +
          `const READER = ${JSON.stringify(READER)}\n${worker}`,
      )
    },
  }
}

// Puts the reader's files, which no script imports, into the build, and
// serves them from the development server. The large ones are downloaded
// the first time either needs them.
function reader(): Plugin {
  let outDir = ''
  return {
    name: 'gakufu-reader',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use(`/${READER}`, (request, response, next) => {
        const name = new URL(request.url ?? '/', 'http://localhost').pathname
        readerFiles()
          .then((files) => {
            const file = files.find((one) => `/${one.name}` === name)
            if (!file) return next()
            response.setHeader('Content-Type', typeOf(name))
            createReadStream(file.path).pipe(response)
          })
          .catch(next)
      })
    },
    async writeBundle() {
      for (const { name, path } of await readerFiles()) {
        const copy = join(outDir, READER, name)
        await mkdir(dirname(copy), { recursive: true })
        await copyFile(path, copy)
      }
    },
  }
}

// A browser compiles WebAssembly, and imports a script, only when each is
// served as what it is.
function typeOf(name: string): string {
  if (name.endsWith('.wasm')) return 'application/wasm'
  if (/\.m?js$/.test(name)) return 'text/javascript'
  if (name.endsWith('.json')) return 'application/json'
  return 'application/octet-stream'
}

export default defineConfig({
  // Relative addresses, so the build works from any folder of a server.
  base: './',
  // The development server looks for packages from here before the page
  // opens. Found only when the transcriber starts, its own would have the
  // page reload in the middle of a take.
  optimizeDeps: {
    entries: [
      'index.html',
      'src/transcribe.worker.ts',
      'src/readPages.worker.ts',
      '../../packages/reader/src/drawPages.worker.ts',
      'src/book/pages.worker.ts',
    ],
  },
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    changelogList(),
    sendToGakufu(),
    sampledSounds(),
    reader(),
    serviceWorker(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // What every visit starts with is one file, which is smaller to fetch
        // than the same split by which later part shares what of it.
        codeSplitting: { groups: [{ name: 'start', tags: ['$initial'] }] },
        // A chunk that only hands on what another holds has no modules of
        // its own, and is told by the module it stands for.
        chunkFileNames: ({ name, facadeModuleId, moduleIds }) => {
          const isForPlace = [facadeModuleId ?? '', ...moduleIds].some(
            isOfPlace,
          )
          if (isForPlace) return `${LATER}place/[name]-[hash].js`
          if (name === SOUNDFONTS) {
            return `${LATER}${SOUNDFONTS}/[name]-[hash].js`
          }
          return 'assets/[name]-[hash].js'
        },
        assetFileNames: ({ originalFileNames }) =>
          `${folderOf(originalFileNames)}[name]-[hash][extname]`,
      },
    },
  },
  worker: {
    // Every worker is started as a module, and ONNX Runtime's script waits at
    // its top level, which only a module may.
    format: 'es',
    rolldownOptions: {
      output: {
        entryFileNames: ({ name }) => `${folderOfWorker(name)}[name]-[hash].js`,
        // What a worker's packages bring that is the reader's: ONNX
        // Runtime's WebAssembly, and the files of homr that are changed.
        assetFileNames: ({ names }) =>
          `${names.some(isOfReader) ? READER : LATER}[name]-[hash][extname]`,
      },
    },
  },
})
