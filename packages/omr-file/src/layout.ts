// Works out where each measure of the recognized score stands on the page
// images.

import { child, childrenNamed, type XmlElement } from '@gakufu/core'
import type { Layout, PageLayout } from '@gakufu/omr-client'
import { confidenceAt } from './confidence.ts'
import { numberOf, readSheet, type SheetInfo } from './omrFile.ts'
import { readMeasures, type ReadMeasure } from './readMeasures.ts'

// Sheets that follow each other and were exported as one score.
export type Stretch = { sheets: number[]; score: XmlElement }

// One page for each of `sheets`, in their order. `stretches` are the pieces
// the recognized score was joined from, in order.
export async function readLayout(
  omrFile: Uint8Array,
  sheets: SheetInfo[],
  stretches: Stretch[],
): Promise<Layout> {
  const pages = new Map<number, PageLayout>()
  let measuresBefore = 0
  for (const { sheets: numbers, score } of stretches) {
    const found: { page: PageLayout; measure: ReadMeasure }[] = []
    let numberBefore = 0
    for (const sheet of sheets.filter((s) => numbers.includes(s.number))) {
      // A sheet takes a noticeable part of a second to read, so a service's
      // other requests, or a page's clicks, get their turn in between.
      await nextTurn()
      const content = readSheet(omrFile, sheet.number)
      const page = emptyPage(content)
      pages.set(sheet.number, page)
      for (const [index, element] of childrenNamed(content, 'page').entries()) {
        for (const measure of readMeasures(element, numberBefore)) {
          found.push({ page, measure })
        }
        numberBefore += sheet.measureNumberSteps[index] ?? 0
      }
    }
    const measures = found.map(({ measure }) => measure)
    const scoreNumbers = measureNumbers(score)
    const indexes = placeInScore(measures, scoreNumbers)
    found.forEach(({ page, measure }, index) => {
      const { left, top, right, bottom } = measure
      const confidence = confidenceAt(measures, index)
      for (const placed of indexes[index] ?? []) {
        page.measures.push({
          measure: measuresBefore + placed,
          left,
          top,
          right,
          bottom,
          ...(confidence === undefined ? {} : { confidence }),
        })
      }
    })
    measuresBefore += scoreNumbers.length
  }
  return {
    pages: sheets.map(
      ({ number }) =>
        pages.get(number) ?? emptyPage(readSheet(omrFile, number)),
    ),
  }
}

// Resolves once the work already waiting has run. A message does that in
// browsers and in Node alike, without a timer's delay.
function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(undefined)
  })
}

function emptyPage(sheet: XmlElement): PageLayout {
  const picture = child(sheet, 'picture')
  if (!picture) throw new Error('A sheet has no picture size')
  return {
    width: numberOf(picture, 'width'),
    height: numberOf(picture, 'height'),
    measures: [],
  }
}

function measureNumbers(score: XmlElement): string[] {
  const part = child(score, 'part')
  if (!part) throw new Error('The score has no part')
  return childrenNamed(part, 'measure').map(
    (measure) => measure.attributes.number ?? '',
  )
}

// For each measure on the page, the indexes of the score's measures it
// stands for. That is one, except that a rest over several measures is one
// measure on the page and several in the score. The two are matched by
// number, in order, because numbers alone repeat.
function placeInScore(
  measures: ReadMeasure[],
  scoreNumbers: string[],
): number[][] {
  let from = 0
  const starts = measures.map(({ number }) => {
    const start = scoreNumbers.indexOf(number, from)
    if (start >= 0) from = start + 1
    return start
  })
  return starts.map((start, index) => {
    if (start < 0) return []
    const next = starts.slice(index + 1).find((later) => later >= 0)
    const end = next ?? scoreNumbers.length
    return Array.from({ length: end - start }, (_, offset) => start + offset)
  })
}
