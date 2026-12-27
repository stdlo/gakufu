// Reads Audiveris's project file: a zip with a `book.xml` that lists the
// sheets, and for each sheet read a `sheet#N` folder with its page image
// and everything recognized on it.

import { child, childrenNamed, parseXml, type XmlElement } from '@gakufu/core'
import { unzipSync } from 'fflate'

// Unzipped, a dense page takes some megabytes. A small archive can claim to
// hold far more than memory does.
const LARGEST_ENTRY = 200_000_000

export type SheetInfo = {
  number: number
  // The engine opened the sheet and kept its page image.
  hasImage: boolean
  // The engine read music on the sheet, through to the last step.
  recognized: boolean
  // For each page of a recognized sheet, how far it moves the measure
  // numbers of the pages after it.
  measureNumberSteps: number[]
}

// The PDF or image the engine read, as the path it had then.
export function readInputPath(omrFile: Uint8Array): string | undefined {
  return readXml(omrFile, 'book.xml').attributes.path
}

export function readSheetList(omrFile: Uint8Array): SheetInfo[] {
  const names = new Set<string>()
  unzipSync(omrFile, {
    filter: (entry) => {
      names.add(entry.name)
      return false
    },
  })
  return childrenNamed(readXml(omrFile, 'book.xml'), 'sheet').map((sheet) => {
    const number = numberOf(sheet, 'number')
    const steps = child(sheet, 'steps')?.text.trim().split(/\s+/) ?? []
    const recognized =
      sheet.attributes.invalid !== 'true' && steps.includes('PAGE')
    return {
      number,
      hasImage: names.has(imageEntry(number)),
      recognized,
      measureNumberSteps: recognized
        ? childrenNamed(sheet, 'page').map((page) =>
            numberOf(page, 'delta-measure-id'),
          )
        : [],
    }
  })
}

export function readSheet(omrFile: Uint8Array, sheet: number): XmlElement {
  return readXml(omrFile, `sheet#${sheet}/sheet#${sheet}.xml`)
}

// The page image as PNG.
export function readSheetImage(omrFile: Uint8Array, sheet: number): Uint8Array {
  return readEntry(omrFile, imageEntry(sheet))
}

export function numberOf(element: XmlElement, attribute: string): number {
  const text = element.attributes[attribute]
  const value = Number(text)
  if (!text || !Number.isFinite(value)) {
    throw new Error(`<${element.name}> has no number in "${attribute}"`)
  }
  return value
}

function imageEntry(sheet: number): string {
  return `sheet#${sheet}/BINARY.png`
}

function readXml(omrFile: Uint8Array, name: string): XmlElement {
  return parseXml(new TextDecoder().decode(readEntry(omrFile, name)))
}

function readEntry(omrFile: Uint8Array, name: string): Uint8Array {
  const entry = unzipSync(omrFile, {
    filter: (file) => {
      if (file.name !== name) return false
      if (file.originalSize > LARGEST_ENTRY) {
        throw new Error(`${name} in the project file is too large`)
      }
      return true
    },
  })[name]
  if (!entry) throw new Error(`The project file has no ${name}`)
  return entry
}
