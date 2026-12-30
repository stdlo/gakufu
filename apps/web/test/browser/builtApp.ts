// The app, built once for a whole run of the browser tests: the test runner
// builds it before the first file with `--test-global-setup`, and removes
// it after the last.

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'

// The setting that names the run's folder to each test file.
const FOLDER = 'GAKUFU_BUILT_APP'
const APP = 'app'
const PACKAGES = 'packages.json'

// Notes the packages whose code a build puts in the app.
function notePackages(packages: Set<string>): Plugin {
  return {
    name: 'note-packages',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue
        for (const id of Object.keys(file.modules)) {
          const [folder] = /^.*node_modules\/(@[^/]+\/)?[^/]+/.exec(id) ?? []
          if (folder) packages.add(folder)
        }
      }
    },
  }
}

export async function globalSetup(): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-built-'))
  const packages = new Set<string>()
  // On GitHub a build is named for its commit. Here it is "dev" everywhere.
  delete process.env.GITHUB_SHA
  await build({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'silent',
    plugins: [notePackages(packages)],
    worker: { plugins: () => [notePackages(packages)] },
    build: { outDir: join(folder, APP), emptyOutDir: true },
  })
  await writeFile(join(folder, PACKAGES), JSON.stringify([...packages]))
  process.env[FOLDER] = folder
}

export async function globalTeardown(): Promise<void> {
  const folder = process.env[FOLDER]
  if (folder?.startsWith(join(tmpdir(), 'gakufu-built-'))) {
    await rm(folder, { recursive: true })
  }
}

function runFolder(): string {
  const folder = process.env[FOLDER]
  if (!folder) {
    throw new Error(
      'The app is built once for a run of the browser tests: start them ' +
        'with `pnpm test:browser` or `pnpm test:area`.',
    )
  }
  return folder
}

// The folder of the built app.
export function builtApp(): string {
  return join(runFolder(), APP)
}

// The folder of each package with code in the built app.
export async function builtPackages(): Promise<string[]> {
  return JSON.parse(await readFile(join(runFolder(), PACKAGES), 'utf8'))
}
