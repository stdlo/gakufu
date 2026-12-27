// Turns a PDF or an image into a score with Audiveris.

import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, parse } from 'node:path'
import {
  formatXml,
  parseXml,
  readMxl,
  writeMxl,
  type XmlElement,
} from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { runEngine } from './engine.ts'
import { joinScores } from './joinScores.ts'
import { readLayout, type Stretch } from './layout.ts'
import { readSheetList, type SheetInfo } from './omrFile.ts'
import { explainFailure } from './recognitionError.ts'

export type RecognitionRequest = {
  engine: string
  // The file to read, alone in a folder that takes everything the engine
  // writes.
  input: string
  // Which of its pages to read, such as "2 4-6". Every page when left out.
  pages?: string
  onLine: (line: string) => void
  signal: AbortSignal
}

export type Recognition = {
  scoreFile: string
  layout: Layout
  // Where the page images are: this project file, under these sheet
  // numbers, in the layout's order.
  projectFile: string
  sheets: number[]
}

// Left on, this takes an indented system for the start of another movement
// and writes a file for each. One PDF is one score here.
const ONE_MOVEMENT = [
  '-constant',
  'org.audiveris.omr.sheet.ProcessingSwitches.indentations=false',
]

export async function recognize(
  request: RecognitionRequest,
): Promise<Recognition> {
  const { dir: folder, name } = parse(request.input)
  const projectFile = join(folder, `${name}.omr`)
  const scoreFile = join(folder, `${name}.mxl`)
  const output: string[] = []
  const engine: Engine = (file, pages) =>
    exportScore(request, file, pages, (line) => {
      output.push(line)
      request.onLine(line)
    })

  const exitCode = await engine(request.input, request.pages)
  if (!existsSync(projectFile)) throw explainFailure(output)
  const sheets = readSheetList(await readFile(projectFile))

  // The exit code alone doesn't tell success: an unreadable file exits 0.
  if (exitCode === 0 && existsSync(scoreFile)) {
    const read = adjacentRuns(sheets).flat()
    const stretch = { sheets: read, score: await readScore(scoreFile) }
    return describe(projectFile, sheets, [stretch], scoreFile)
  }

  // One page without music fails the export of all the others, and pages
  // with a gap between them become scores whose files can overwrite each
  // other. The project file still holds every page that was read, so each
  // run of adjacent pages is exported from it on its own.
  const stretches = await exportRuns(engine, projectFile, adjacentRuns(sheets))
  if (stretches.length === 0) throw explainFailure(output)
  const joinedFile = join(folder, 'joined.mxl')
  const joined = joinScores(stretches.map(({ score }) => score))
  await writeFile(joinedFile, writeMxl(formatXml(joined)))
  return describe(projectFile, sheets, stretches, joinedFile)
}

// Exports a file's score, some of its pages or all of them, and resolves to
// the exit code.
type Engine = (file: string, pages?: string) => Promise<number | null>

async function exportScore(
  { engine, signal }: RecognitionRequest,
  file: string,
  pages: string | undefined,
  onLine: (line: string) => void,
): Promise<number | null> {
  const folder = dirname(file)
  const exitCode = await runEngine({
    command: engine,
    args: [
      '-batch',
      '-export',
      ...ONE_MOVEMENT,
      ...(pages ? ['-sheets', ...pages.split(' ')] : []),
      '-output',
      folder,
      '--',
      file,
    ],
    // The engine's own log goes in the job's folder, to be deleted with the
    // job.
    cacheDir: join(folder, 'cache'),
    onLine,
    signal,
  })
  signal.throwIfAborted()
  return exitCode
}

async function exportRuns(
  engine: Engine,
  projectFile: string,
  runs: number[][],
): Promise<Stretch[]> {
  const stretches: Stretch[] = []
  for (const run of runs) {
    const pages = `${run[0]}-${run.at(-1)}`
    // The engine writes beside a project file, under a name that depends on
    // what else the file holds. In a folder of its own there is only one.
    const folder = join(dirname(projectFile), `pages-${pages}`)
    await mkdir(folder)
    const copy = join(folder, basename(projectFile))
    await copyFile(projectFile, copy)
    await engine(copy, pages)
    const exported = (await readdir(folder)).find((f) => f.endsWith('.mxl'))
    if (exported) {
      const score = await readScore(join(folder, exported))
      stretches.push({ sheets: run, score })
    }
  }
  return stretches
}

async function describe(
  projectFile: string,
  sheets: SheetInfo[],
  stretches: Stretch[],
  scoreFile: string,
): Promise<Recognition> {
  const shown = sheets.filter((sheet) => sheet.hasImage)
  return {
    scoreFile,
    layout: await readLayout(await readFile(projectFile), shown, stretches),
    projectFile,
    sheets: shown.map((sheet) => sheet.number),
  }
}

async function readScore(file: string): Promise<XmlElement> {
  return parseXml(readMxl(await readFile(file)))
}

// The recognized sheets' numbers, split wherever one is missing between two.
function adjacentRuns(sheets: SheetInfo[]): number[][] {
  const runs: number[][] = []
  for (const { number, recognized } of sheets) {
    if (!recognized) continue
    const run = runs.at(-1)
    if (run?.at(-1) === number - 1) run.push(number)
    else runs.push([number])
  }
  return runs
}
