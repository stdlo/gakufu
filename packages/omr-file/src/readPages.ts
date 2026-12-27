// Reads a project file that a user chose together with the score Audiveris
// exported from it.

import { child, childrenNamed, parseXml, type XmlElement } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { readLayout } from './layout.ts'
import { readInputPath, readSheetImage, readSheetList } from './omrFile.ts'

// The pages a score was read from: their images as PNG, in the layout's
// order.
export type Pages = { images: Uint8Array[]; layout: Layout }

const SHEET_FIELD = /^source-sheet-(\d+)$/

// Fails with a sentence for the user when the two files don't belong
// together. `musicXml` is the score's text.
export async function readPages(
  omrFile: Uint8Array,
  musicXml: string,
): Promise<Pages> {
  const { inputPath, sheets } = openProject(omrFile)
  const score = parseXml(musicXml)
  const source = readSource(score)
  const recognized = new Set(
    sheets.filter((sheet) => sheet.recognized).map((sheet) => sheet.number),
  )
  if (
    source.path !== inputPath ||
    source.sheets.length === 0 ||
    !source.sheets.every((number) => recognized.has(number))
  ) {
    throw new Error(
      'The .omr file is not from the same conversion as the score. ' +
        'Choose the two files that were made together.',
    )
  }
  const shown = sheets.filter((sheet) => sheet.hasImage)
  return {
    images: shown.map(({ number }) => readSheetImage(omrFile, number)),
    layout: await readLayout(omrFile, shown, [
      { sheets: source.sheets, score },
    ]),
  }
}

function openProject(omrFile: Uint8Array) {
  try {
    return {
      inputPath: readInputPath(omrFile),
      sheets: readSheetList(omrFile),
    }
  } catch (error) {
    throw new Error('The .omr file is damaged, or is not from Audiveris.', {
      cause: error,
    })
  }
}

// Audiveris writes into a score the file it read, and has a field for each
// sheet the score is from. A project with a page without music in between
// has several scores, each from some of its sheets.
function readSource(score: XmlElement): { path?: string; sheets: number[] } {
  const miscellaneous = child(child(score, 'identification'), 'miscellaneous')
  const fields = miscellaneous
    ? childrenNamed(miscellaneous, 'miscellaneous-field')
    : []
  return {
    path: fields.find(({ attributes }) => attributes.name === 'source-file')
      ?.text,
    sheets: fields.flatMap(({ attributes }) => {
      const number = SHEET_FIELD.exec(attributes.name ?? '')?.[1]
      return number === undefined ? [] : Number(number)
    }),
  }
}
