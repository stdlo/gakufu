// A PDF made of pictures of pages, each packed as it is in its own file, and of
// the lines written over them.

import type { Box } from './book.ts'
import { joined, type Packed } from './files.ts'
import type { Curve, Point } from './marks.ts'

// A picture as it is put in a PDF: rows packed as a PNG's are, or a JPEG.
export type PdfPicture =
  | Packed
  | { width: number; height: number; jpeg: Uint8Array }

// A line written over the pictures, of a colour as `#rrggbb`, and the part of
// the page it is seen on.
export type PdfLine = {
  curve: Curve
  width: number
  colour: string
  within: Box
}

// A page and what is on it, each by its place from the page's top left corner.
// All sizes are in the PDF's own unit, 1/72 inch.
export type PdfPage = {
  width: number
  height: number
  pictures: {
    picture: PdfPicture
    left: number
    top: number
    width: number
    height: number
  }[]
  lines: PdfLine[]
}

function pictureEntries(picture: PdfPicture): string {
  const size = `/Width ${picture.width} /Height ${picture.height}`
  const entries = `/Type /XObject /Subtype /Image ${size}`
  if ('jpeg' in picture) {
    return `${entries} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`
  }
  // Predictor 15 is a PNG's way of packing its rows.
  const rows = `/Predictor 15 /Colors 1 /BitsPerComponent ${picture.bits} /Columns ${picture.width}`
  return `${entries} /ColorSpace /DeviceGray /BitsPerComponent ${picture.bits} /Filter /FlateDecode /DecodeParms << ${rows} >>`
}

// A text as a PDF holds one in any script: UTF-16, written as hex digits.
function hexText(text: string): string {
  const units = Array.from({ length: text.length }, (_, at) =>
    text.charCodeAt(at).toString(16).padStart(4, '0'),
  )
  return `<feff${units.join('')}>`
}

// A line as a PDF draws one, on a page so high. A PDF bends a curve by two
// places, each two thirds of the way to the one that pulls it.
function drawnLine(line: PdfLine, high: number): string {
  const { curve, width, colour, within } = line
  const number = (value: number) => value.toFixed(3)
  // A PDF counts heights from the foot of the page.
  const at = ({ x, y }: Point) => `${number(x)} ${number(high - y)}`
  const toward = (from: Point, to: Point) =>
    at({
      x: from.x + (2 / 3) * (to.x - from.x),
      y: from.y + (2 / 3) * (to.y - from.y),
    })
  const inks = [1, 3, 5].map((digit) =>
    number(Number.parseInt(colour.slice(digit, digit + 2), 16) / 255),
  )
  const [wide, tall] = [within.right - within.left, within.bottom - within.top]
  const corner = at({ x: within.left, y: within.bottom })
  let from = curve.start
  const curves = curve.curves.map(({ pull, end }) => {
    const drawn = `${toward(from, pull)} ${toward(end, pull)} ${at(end)} c`
    from = end
    return drawn
  })
  return [
    `q ${corner} ${number(wide)} ${number(tall)} re W n`,
    `1 J 1 j ${inks.join(' ')} RG ${number(width)} w`,
    `${at(curve.start)} m`,
    // A dot is a line to where it starts.
    `${at(curve.start)} l`,
    ...curves,
    'S Q',
  ].join('\n')
}

export function pdfOf(
  title: string,
  pages: PdfPage[],
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const starts: number[] = []
  let length = 0
  const add = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  const addObject = (number: number, entries: string, stream?: Uint8Array) => {
    starts[number] = length
    if (!stream) return add(`${number} 0 obj\n<< ${entries} >>\nendobj\n`)
    add(`${number} 0 obj\n<< ${entries} /Length ${stream.length} >>\nstream\n`)
    add(stream)
    add('\nendstream\nendobj\n')
  }

  add('%PDF-1.5\n')
  // The first three objects are the file's own: its pages, which are listed
  // once all have a number, its catalogue, and its title.
  let last = 3
  const listed: string[] = []
  for (const page of pages) {
    const names: string[] = []
    const drawn: string[] = []
    for (const [index, placed] of page.pictures.entries()) {
      const { picture, left, top, width, height } = placed
      last += 1
      const data = 'jpeg' in picture ? picture.jpeg : picture.data
      addObject(last, pictureEntries(picture), data)
      names.push(`/P${index} ${last} 0 R`)
      // A PDF counts heights from the foot of the page.
      const place = [width, 0, 0, height, left, page.height - top - height]
      const numbers = place.map((value) => value.toFixed(3)).join(' ')
      drawn.push(`q ${numbers} cm /P${index} Do Q`)
    }
    drawn.push(...page.lines.map((line) => drawnLine(line, page.height)))
    const [contents, number] = [last + 1, last + 2]
    last = number
    addObject(contents, '', encoder.encode(drawn.join('\n')))
    const box = `[0 0 ${page.width.toFixed(3)} ${page.height.toFixed(3)}]`
    addObject(
      number,
      `/Type /Page /Parent 1 0 R /MediaBox ${box} /Contents ${contents} 0 R ` +
        `/Resources << /XObject << ${names.join(' ')} >> >>`,
    )
    listed.push(`${number} 0 R`)
  }
  addObject(
    1,
    `/Type /Pages /Count ${pages.length} /Kids [${listed.join(' ')}]`,
  )
  addObject(2, '/Type /Catalog /Pages 1 0 R')
  addObject(3, `/Title ${hexText(title)}`)

  const table = length
  const rows = starts
    .slice(1)
    .map((start) => `${String(start).padStart(10, '0')} 00000 n \n`)
  add(`xref\n0 ${last + 1}\n0000000000 65535 f \n${rows.join('')}`)
  add(
    `trailer\n<< /Size ${last + 1} /Root 2 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`,
  )
  return joined(parts)
}
