// Books made for the tests: pages of music with every mark on them known, as a
// scanned PDF, as photos, and as print.

import { crc32, deflateSync } from 'node:zlib'
import type { FileChooser, Page as BrowserPage } from 'playwright'
import { sixteenGrays } from '@gakufu/pages/files'
import { pdfOf } from '@gakufu/pages/pdf'
import {
  madePage,
  seen,
  type Page,
  type Seen,
} from '../../../../packages/pages/test/madePage.ts'

export type ChosenFile = { name: string; mimeType: string; buffer: Buffer }

// Chooses files with “Choose files”, in Import, which is open.
export async function chooseInImport(
  page: BrowserPage,
  files: Parameters<FileChooser['setFiles']>[0],
): Promise<void> {
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose files' }).click()
  await (await choosing).setFiles(files)
}

// A sheet of letter paper, in a PDF's own unit.
const SHEET = { width: 612, height: 867 }

const SCAN: Seen = { slant: 1.2, paper: [228, 228, 228], ink: 40, grain: 0.02 }

export async function scannedPdf(
  pages: Page[],
  how: Seen = SCAN,
): Promise<ChosenFile> {
  const sheets = await Promise.all(
    pages.map(async (page, index) => {
      const { width, height, data } = seen(page, { ...how, seed: index + 3 })
      const gray = Uint8Array.from(
        { length: width * height },
        (_, at) => data[at * 4] ?? 0,
      )
      const picture = await sixteenGrays({ width, height, data: gray })
      return {
        ...SHEET,
        pictures: [{ picture, left: 0, top: 0, ...SHEET }],
        lines: [],
      }
    }),
  )
  return {
    name: 'Finger book.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdfOf('', sheets)),
  }
}

// So many pages a notation program made, of lines, and of a word in a font that
// the PDF names and does not hold.
export function printedPdf(pages: number): ChosenFile {
  const lines = Array.from({ length: 50 }, (_, line) => {
    const y = 800 - Math.floor(line / 5) * 70 - (line % 5) * 6
    return `40 ${y} m 572 ${y} l S`
  }).join('\n')
  const numbers = Array.from({ length: pages }, (_, index) => index * 2 + 3)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages} /Kids [${numbers.map((number) => `${number} 0 R`).join(' ')}] >>`,
    ...numbers.flatMap((number, index) => {
      // A block for each page that tells it from the others.
      const drawn = `0.6 w\n${lines}\n${40 + index * 60} 40 30 20 re f\nBT /F 12 Tf 40 820 Td (Etude) Tj ET`
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 867] /Resources << /Font << /F << /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >> >> >> /Contents ${number + 1} 0 R >>`,
        `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
      ]
    }),
  ]
  const starts: number[] = []
  let pdf = '%PDF-1.4\n'
  for (const [index, object] of objects.entries()) {
    starts.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const rows = starts.map(
    (start) => `${`${start}`.padStart(10, '0')} 00000 n \n`,
  )
  const size = objects.length + 1
  pdf += `xref\n0 ${size}\n0000000000 65535 f \n${rows.join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
  return {
    name: 'Printed.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdf, 'latin1'),
  }
}

function chunk(name: string, body: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(name, 'latin1'), body])
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(body.length)
  check.writeUInt32BE(crc32(named))
  return Buffer.concat([length, named, check])
}

// A picture in colour as a PNG file.
export function pictureOf(
  { width, height, data }: ReturnType<typeof seen>,
  name: string,
): ChosenFile {
  const rows = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [from, to] = [(y * width + x) * 4, y * (width * 3 + 1) + 1 + x * 3]
      rows.set(data.subarray(from, from + 3), to)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8)
  const buffer = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return { name, mimeType: 'image/png', buffer }
}

// A page as a camera saw it, in colour.
export function photoOf(page: Page, name: string, how: Seen = {}): ChosenFile {
  const photo = seen(page, {
    slant: -2,
    curl: 10,
    shadow: 0.5,
    paper: [225, 215, 195],
    ink: 50,
    grain: 0.02,
    ...how,
  })
  return pictureOf(photo, name)
}

export { madePage }
