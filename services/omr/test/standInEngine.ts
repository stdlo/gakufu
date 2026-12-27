#!/usr/bin/env node
// Stands in for Audiveris in the tests. It takes the same arguments and
// writes the files a real run of Audiveris 5.11.0 wrote for the minuet in
// fixtures/pdf. What it does with an upload is written in the upload.

import { spawn } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'

const fixtures = join(
  import.meta.dirname,
  '../../../packages/omr-file/test/fixtures',
)
const minuetScore = join(fixtures, 'minuet.mxl')
const minuetProject = join(fixtures, 'minuet.omr')

const args = process.argv.slice(2)
const file = args.at(-1) ?? ''
const folder = args[args.indexOf('-output') + 1] ?? ''
const name = basename(file, extname(file))

if (args[0] === '-version') {
  console.log('Audiveris\n- Version:      5.11.0')
} else if (extname(file) === '.omr') {
  if (hasMusic(file)) {
    copyFileSync(minuetScore, join(folder, `${name}.mvtnull.mxl`))
  }
} else {
  readUpload(readFileSync(file, 'utf8'))
}

// Whether any sheet of a project file was read through to the last step.
function hasMusic(project: string): boolean {
  const book = unzipSync(readFileSync(project))['book.xml']
  return book !== undefined && strFromU8(book).includes('PAGE')
}

function readUpload(upload: string): void {
  if (upload.includes('damaged')) {
    console.log('WARN  [input] ImageLoading 216  | Cannot find a loader for it')
    writeFileSync(join(folder, `${name}.omr`), projectOf([]))
  } else if (upload.includes('title page alone')) {
    printPages(1)
    console.log('WARN  [input] PeakGraph 305  | No system found')
    writeFileSync(join(folder, `${name}.omr`), projectOf(['title']))
    process.exitCode = 1
  } else if (upload.includes('title page between')) {
    printPages(3)
    writeFileSync(
      join(folder, `${name}.omr`),
      projectOf(['minuet', 'title', 'minuet']),
    )
    process.exitCode = 1
  } else if (upload.includes('slow')) {
    // As a script that starts Java would, it leaves the work to a child.
    const child = spawn('sleep', ['600'], { stdio: 'inherit' })
    console.log(`Working in process ${child.pid}`)
  } else {
    printPages(1)
    copyFileSync(minuetProject, join(folder, `${name}.omr`))
    copyFileSync(minuetScore, join(folder, `${name}.mxl`))
  }
}

function printPages(count: number): void {
  const numbers = Array.from({ length: count }, (_, index) => index + 1)
  const sheets = numbers.map((number) => `#${number}`).join('')
  console.log(`INFO  [] Book 1929 | Book reaching PAGE on sheets:[${sheets}]`)
  for (const number of numbers) {
    console.log(`INFO  [input#${number}] Book 2050 | End of Stub#${number}`)
  }
}

// A project file with these sheets, each music one a copy of the minuet's.
function projectOf(sheets: ('minuet' | 'title')[]): Uint8Array {
  const minuet = unzipSync(readFileSync(minuetProject))
  const image = minuet['sheet#1/BINARY.png'] ?? new Uint8Array()
  const content = minuet['sheet#1/sheet#1.xml'] ?? new Uint8Array()
  const listed = /<sheet number="1">[^]*<\/sheet>/.exec(
    strFromU8(minuet['book.xml'] ?? new Uint8Array()),
  )?.[0]
  const files: Record<string, Uint8Array> = {}
  const list = sheets.map((kind, index) => {
    const number = index + 1
    const folderName = `sheet#${number}`
    files[`${folderName}/BINARY.png`] = image
    files[`${folderName}/${folderName}.xml`] =
      kind === 'minuet'
        ? content
        : strToU8('<sheet><picture width="2550" height="3299"/></sheet>')
    return kind === 'minuet'
      ? listed?.replace('number="1"', `number="${number}"`)
      : `<sheet number="${number}" invalid="true"><steps>LOAD</steps></sheet>`
  })
  files['book.xml'] = strToU8(`<book>${list.join('')}</book>`)
  return zipSync(files)
}
