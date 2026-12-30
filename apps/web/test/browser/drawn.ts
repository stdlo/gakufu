// Reads a drawn score back out of the page: what a player sees, and nothing
// of what the app meant to draw. Every note head, accidental, and flag is a
// character of a music font at a place, and every stem, beam, and tie a path.

export type Glyph = { code: string; x: number; y: number }
type Stem = { x: number; from: number; to: number }
export type DrawnNote = {
  glyphs: Glyph[]
  stem: Stem | undefined
  flags: string[]
}
export type DrawnStaff = {
  // The y of each staff line, from the top one down.
  lines: number[]
  clef: Glyph[]
  // The clef before its last barline, which the next measure is in.
  nextClef: Glyph[]
  key: Glyph[]
  time: Glyph[]
}
// A beam's stems, and the x each of its bars reaches from and to.
export type DrawnBeam = { stems: Stem[]; bars: { from: number; to: number }[] }
export type DrawnMeasure = {
  staves: DrawnStaff[]
  notes: DrawnNote[]
  beams: DrawnBeam[]
}
// Where each tie of a system starts and ends.
export type DrawnTie = { from: Glyph; to: Glyph }
export type DrawnSystem = { measures: DrawnMeasure[]; ties: DrawnTie[] }

// Runs in the page, so it can use nothing from outside itself.
export function readSystem(svg: Element): DrawnSystem {
  const numbers = (path: Element | null) =>
    (path?.getAttribute('d')?.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const glyphOf = (text: Element): Glyph[] =>
    Array.from(text.textContent, (character) => ({
      code: character.codePointAt(0)?.toString(16) ?? '',
      x: Number(text.getAttribute('x')),
      y: Number(text.getAttribute('y')),
    }))
  const glyphs = (parent: Element): Glyph[] =>
    [...parent.querySelectorAll('text')].flatMap(glyphOf)
  const stem = (element: Element): Stem => {
    const [x = NaN, from = NaN, , to = NaN] = numbers(
      element.querySelector('path'),
    )
    return { x, from, to }
  }

  const system: DrawnSystem = { measures: [], ties: [] }
  let isInStaves = false
  // The middle of the measure being read.
  let middle = NaN
  for (const element of svg.children) {
    const kind = element.getAttribute('class')
    const measure = system.measures.at(-1)
    if (kind === 'vf-stave') {
      const lines = [...element.querySelectorAll('path')].map(numbers)
      const [left = NaN, , right = NaN] = lines[0] ?? []
      middle = (left + right) / 2
      const staff: DrawnStaff = {
        lines: lines.map(([, y = NaN]) => y),
        clef: [],
        nextClef: [],
        key: [],
        time: [],
      }
      if (isInStaves) measure?.staves.push(staff)
      else system.measures.push({ staves: [staff], notes: [], beams: [] })
      isInStaves = true
    } else if (kind === 'vf-clef') {
      const staff = measure?.staves.at(-1)
      const drawn = glyphs(element)
      const isFirst = drawn.every(({ x }) => x < middle)
      staff?.[isFirst ? 'clef' : 'nextClef'].push(...drawn)
    } else if (kind === 'vf-keysignature') {
      measure?.staves.at(-1)?.key.push(...glyphs(element))
    } else if (kind === 'vf-timesignature') {
      measure?.staves.at(-1)?.time.push(...glyphs(element))
    } else if (kind === 'vf-stavenote') {
      isInStaves = false
      // The small notes before a note are drawn inside it, each a note of
      // its own and several under a beam of their own, and are none of the
      // note's heads, stem, or flag.
      const ownOf = (name: string) =>
        [...element.querySelectorAll(name)].filter(
          (part) => part.closest('.vf-stavenote, .vf-beam') === element,
        )
      const [own] = ownOf('.vf-stem')
      measure?.notes.push({
        glyphs: ownOf('.vf-notehead text').flatMap(glyphOf),
        stem: own ? stem(own) : undefined,
        flags: ownOf('.vf-flag text')
          .flatMap(glyphOf)
          .map(({ code }) => code),
      })
    } else if (kind === 'vf-beam') {
      measure?.beams.push({
        stems: [...element.querySelectorAll('.vf-stem')].map(stem),
        bars: [...element.children]
          .filter(({ tagName }) => tagName === 'path')
          .map((bar) => {
            const [one = NaN, , , , other = NaN] = numbers(bar)
            return { from: Math.min(one, other), to: Math.max(one, other) }
          }),
      })
    } else if (kind === 'vf-stavetie') {
      const [x = NaN, y = NaN, , , toX = NaN, toY = NaN] = numbers(
        element.querySelector('path'),
      )
      system.ties.push({
        from: { code: '', x, y },
        to: { code: '', x: toX, y: toY },
      })
    }
  }
  return system
}

const CLEFS: Record<string, string> = {
  e050: 'treble',
  e052: 'treble8vb',
  e062: 'bass',
}
const ACCIDENTALS: Record<string, string> = {
  e260: 'b',
  e261: 'n',
  e262: '#',
  e263: '##',
  e264: 'bb',
}
const HEADS: Record<string, string> = {
  e0a2: 'whole',
  e0a3: 'half',
  e0a4: 'black',
}
const RESTS: Record<string, string> = {
  e4e3: 'whole',
  e4e4: 'half',
  e4e5: 'quarter',
  e4e6: 'eighth',
  e4e7: '16th',
  e4e8: '32nd',
  e4e9: '64th',
  // The same rests with a line of their own, off the staff.
  e4f4: 'whole',
  e4f5: 'half',
}
// A dot that lengthens a note stands to its right. One over or under the
// note's head is staccato, and is drawn with the same character.
const DOT = 'e1e7'
// A black head's value by how many flags or beams its stem has.
const BLACK = ['quarter', 'eighth', '16th', '32nd', '64th']
// The flag characters go up and down in turn from the eighth's.
const FLAGS = ['e240', 'e242', 'e244', 'e246']
const FLAGS_DOWN = ['e241', 'e243', 'e245', 'e247']

export function isHead(code: string): boolean {
  return code in HEADS
}

// How many half spaces a y is above the staff's bottom line.
export function lineAt(staff: DrawnStaff, y: number): number {
  const bottom = staff.lines.at(-1) ?? NaN
  const space = bottom - (staff.lines.at(-2) ?? NaN)
  // Font characters stand half a unit above the line drawn for them.
  return Math.round(((bottom - y) * 2) / space)
}

export function clefName([clef, ...others]: Glyph[]): string | undefined {
  if (!clef) return undefined
  const name = CLEFS[clef.code] ?? clef.code
  return others.length > 0 ? `${name} with ${others.length} marks` : name
}

// Each sign of a key signature with the line it stands on: "8#" is a sharp
// on the top line.
export function keySigns(staff: DrawnStaff): string[] {
  return staff.key.map(
    ({ code, y }) => `${lineAt(staff, y)}${ACCIDENTALS[code] ?? code}`,
  )
}

// "3/4", read from its digits.
export function timeName(staff: DrawnStaff): string | undefined {
  if (staff.time.length === 0) return undefined
  const digits = (isUpper: boolean) =>
    staff.time
      .filter(({ y }) => lineAt(staff, y) > 4 === isUpper)
      .map(({ code }) => parseInt(code, 16) - 0xe080)
      .join('')
  return `${digits(true)}/${digits(false)}`
}

function beamOf(note: DrawnNote, beams: DrawnBeam[]) {
  // The stem of a note under a beam is drawn with the beam.
  if (note.stem) return undefined
  const heads = note.glyphs.filter(({ code }) => code in HEADS)
  for (const beam of beams) {
    const index = beam.stems.findIndex((stem) =>
      heads.some(
        ({ x, y }) =>
          (Math.abs(stem.from - y) < 0.01 || Math.abs(stem.to - y) < 0.01) &&
          stem.x > x - 1 &&
          stem.x < x + 13,
      ),
    )
    const stem = beam.stems[index]
    if (stem) return { beam, index, stem }
  }
  return undefined
}

// A note as `tools/verify/drawing.py` writes it, but for its ties.
export function noteName(
  note: DrawnNote,
  staff: DrawnStaff,
  beams: DrawnBeam[],
): string {
  const { glyphs, flags } = note
  const rest = glyphs.find(({ code }) => code in RESTS)
  const heads = glyphs.filter(({ code }) => code in HEADS)
  const right = Math.max(...heads.map(({ x }) => x)) + 8
  const dots = glyphs.filter(({ code, x }) => code === DOT && x > right).length
  const dotted = '.'.repeat(dots / Math.max(heads.length, 1))
  if (rest) return `rest ${RESTS[rest.code]}${dotted}`
  const beamed = beamOf(note, beams)
  const tails = beamed
    ? beamed.beam.bars.filter(
        ({ from, to }) => from < beamed.stem.x + 1 && to > beamed.stem.x - 1,
      ).length
    : flags
        .map((flag) => Math.max(FLAGS.indexOf(flag), FLAGS_DOWN.indexOf(flag)))
        .reduce((sum, index) => sum + index + 1, 0)
  const head = HEADS[heads[0]?.code ?? '']
  const value = head === 'black' ? BLACK[tails] : head
  const hasStem = note.stem !== undefined || beamed !== undefined
  const lines = heads
    .map(({ y }) => {
      const beside = glyphs.filter((glyph) => Math.abs(glyph.y - y) < 0.01)
      const sign = beside.find(({ code }) => code in ACCIDENTALS)
      return { line: lineAt(staff, y), sign: ACCIDENTALS[sign?.code ?? ''] }
    })
    .toSorted((a, b) => a.line - b.line)
    .map(({ line, sign }) => `${line}${sign ?? ''}`)
  const mark = beamed && beamMark(beamed.index, beamed.beam.stems.length)
  return [
    `${value}${dotted}${hasStem === (value === 'whole') ? ' wrong stem' : ''}`,
    ...lines,
    ...(mark ? [mark] : []),
  ].join(' ')
}

function beamMark(index: number, stems: number): string {
  if (index === 0) return '['
  return index === stems - 1 ? ']' : '-'
}

// A measure's notes voice by voice: they are drawn one voice after another,
// so a new one starts where the drawing goes back to the left.
export function drawnVoices(notes: DrawnNote[]): DrawnNote[][] {
  const left = (note: DrawnNote) =>
    Math.min(
      ...note.glyphs
        .filter(({ code }) => code in HEADS || code in RESTS)
        .map(({ x }) => x),
    )
  const voices: DrawnNote[][] = []
  let last = Infinity
  for (const note of notes) {
    const x = left(note)
    if (x <= last) voices.push([])
    voices.at(-1)?.push(note)
    last = x
  }
  return voices
}

export type Box = { left: number; top: number; right: number; bottom: number }

// One character, text, line, or box of a drawing, and the kinds of the
// groups it is in, outermost first. Several music characters drawn as one
// text are one mark.
export type Mark = {
  in: string[]
  text: string
  x: number
  y: number
  width: number
  height: number
  // The size of a text's font, in points.
  size: number
  // The numbers of a path, in the order it is drawn.
  path: number[]
  // An outline is not filled in.
  isOutline: boolean
  // The lengths of a dashed line's dashes and gaps, as the page has them.
  dashes: string
  // The box around all of it as it is drawn, which for a text is as tall as
  // its font.
  box: Box
  // The boxes of its ink: one around a text or a box, and for a line or a
  // curve one around each short piece of it.
  ink: Box[]
  // Where the last letter of a text ends on its line. The box of slanted
  // letters does not say: Firefox makes it as wide as their ink, which
  // leans past the end.
  textEnd: number
}

// Runs in the page, so it can use nothing from outside itself.
export function readMarks(svg: Element): Mark[] {
  const PIECE = 6
  const letters = document.createElement('canvas').getContext('2d')
  const around = (points: DOMPoint[], by = 0): Box => {
    const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)]
    return {
      left: Math.min(...xs) - by,
      top: Math.min(...ys) - by,
      right: Math.max(...xs) + by,
      bottom: Math.max(...ys) + by,
    }
  }
  const inkOfText = (text: SVGTextElement): Box[] => {
    if (!letters) return []
    const { fontStyle, fontWeight, fontSize, fontFamily } =
      getComputedStyle(text)
    letters.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
    const ink = letters.measureText(text.textContent)
    const x = Number(text.getAttribute('x'))
    const y = Number(text.getAttribute('y'))
    // An arpeggio's sign is a text turned on its side.
    const turn = new DOMMatrix(
      getComputedStyle(text.closest('[transform]') ?? text).transform,
    )
    const corners = [
      new DOMPoint(
        x - ink.actualBoundingBoxLeft,
        y - ink.actualBoundingBoxAscent,
      ),
      new DOMPoint(
        x + ink.actualBoundingBoxRight,
        y + ink.actualBoundingBoxDescent,
      ),
    ]
    return [around(corners.map((corner) => corner.matrixTransform(turn)))]
  }
  const inkOfPath = (path: SVGPathElement): Box[] => {
    const isLine = path.getAttribute('stroke') !== 'none'
    const by = isLine ? Number(path.getAttribute('stroke-width') ?? 1) / 2 : 0
    // Each stroke of the pen on its own, for nothing is drawn between two.
    const strokes = (path.getAttribute('d') ?? '').match(/M[^M]*/g) ?? []
    return strokes.flatMap((stroke) => {
      const drawn = document.createElementNS(path.namespaceURI, 'path')
      if (!(drawn instanceof SVGPathElement)) return []
      drawn.setAttribute('d', stroke)
      const length = drawn.getTotalLength()
      const pieces = Math.ceil(length / PIECE)
      return Array.from({ length: pieces }, (_, index) =>
        around(
          [index, index + 1].map((end) =>
            drawn.getPointAtLength((length * end) / pieces),
          ),
          by,
        ),
      )
    })
  }
  return [...svg.querySelectorAll('text, rect, path')]
    .filter((element) => element.getAttribute('opacity') !== '0')
    .map((element) => {
      const groups: string[] = []
      let group = element.parentElement?.closest('g')
      while (group) {
        const kind = group.getAttribute('class')
        if (kind) groups.unshift(kind.replace('vf-', ''))
        group = group.parentElement?.closest('g')
      }
      const number = (name: string) => Number(element.getAttribute(name))
      const drawn = (element as SVGGraphicsElement).getBBox()
      const box = {
        left: drawn.x,
        top: drawn.y,
        right: drawn.x + drawn.width,
        bottom: drawn.y + drawn.height,
      }
      const path = (
        element.getAttribute('d')?.match(/-?\d+(\.\d+)?/g) ?? []
      ).map(Number)
      return {
        in: groups,
        text: Array.from(element.textContent, (character) => {
          const code = character.codePointAt(0) ?? 0
          return code >= 0xe000 && code <= 0xf8ff
            ? code.toString(16)
            : character
        }).join(''),
        x: path[0] ?? number('x'),
        y: path[1] ?? number('y'),
        width: number('width'),
        height: number('height'),
        size: parseFloat(element.getAttribute('font-size') ?? ''),
        path,
        isOutline: element.getAttribute('fill') === 'none',
        dashes: element.getAttribute('stroke-dasharray') ?? '',
        box,
        ink:
          element instanceof SVGTextElement
            ? inkOfText(element)
            : element instanceof SVGPathElement
              ? inkOfPath(element)
              : [box],
        textEnd:
          element instanceof SVGTextElement
            ? number('x') + element.getComputedTextLength()
            : NaN,
      }
    })
}
