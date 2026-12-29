import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { DOWNLOADS, PDFJS, PYODIDE } from '../src/files.ts'

const require = createRequire(import.meta.url)

function read(file: string): Promise<string> {
  return readFile(require.resolve(file), 'utf8')
}

test('a folder of the reader’s files is named after the version of the package installed', async () => {
  const pyodide: { version: string } = JSON.parse(
    await read('pyodide/package.json'),
  )
  const pdfjs: { version: string } = JSON.parse(
    await read('pdfjs-dist/package.json'),
  )
  assert.deepEqual(
    [PYODIDE, PDFJS],
    [`pyodide-${pyodide.version}/`, `pdfjs-dist-${pdfjs.version}/`],
  )
})

test('each Python package downloaded is the file Pyodide’s own list names', async () => {
  const list: {
    packages: Record<string, { file_name: string; sha256: string }>
  } = JSON.parse(await read('pyodide/pyodide-lock.json'))
  const listed = Object.values(list.packages)
  const packages = DOWNLOADS.filter(
    (file) => file.name.startsWith(PYODIDE) && file.name.endsWith('.whl'),
  ).map((file) => [file.name.slice(PYODIDE.length), file.sha256])
  assert.equal(packages.length, 4)
  for (const [name, sha256] of packages) {
    const found = listed.find((entry) => entry.file_name === name)
    assert.equal(found?.sha256, sha256, name)
  }
})
