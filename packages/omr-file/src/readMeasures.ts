// Reads the measures of one sheet from the engine's project file.

import {
  child,
  childrenNamed,
  descendants,
  type XmlElement,
} from '@gakufu/core'
import { numberOf } from './omrFile.ts'

export type ReadMeasure = {
  // The number the exported score gives the measure, such as "12", or "X12"
  // for the second half of a measure that a repeat splits.
  number: string
  left: number
  top: number
  right: number
  bottom: number
  // The grade of the symbol the engine was least sure of, from 0 to 1.
  lowestGrade?: number
  // The engine itself found that the rhythm doesn't add up.
  abnormal: boolean
  // It lasts as long as its time signature says, as far as is known.
  fullLength: boolean
  repeatOnLeft: boolean
  repeatOnRight: boolean
}

// The symbols that decide a measure's notes and rhythm. Text, slurs, and
// the lines a symbol is built from say nothing about those.
const DECIDING_SYMBOLS = new Set([
  'alter',
  'augmentation-dot',
  'beam',
  'clef',
  'flag',
  'head',
  'key',
  'key-alter',
  'rest',
  'time-custom',
  'time-number',
  'time-pair',
  'time-whole',
  'tuplet',
])

type GradedSymbol = { center: number; grade: number }

// `numberBefore` is what the pages before this one add to its numbers.
export function readMeasures(
  page: XmlElement,
  numberBefore: number,
): ReadMeasure[] {
  return childrenNamed(page, 'system').flatMap((system) => {
    const parts = childrenNamed(system, 'part')
    const symbols = readSymbols(system)
    const vertical = readTopAndBottom(parts)
    return childrenNamed(system, 'stack').flatMap((stack, index) => {
      const { special, expected, duration, repeat } = stack.attributes
      // A clef, key, or time after a system's last barline, announcing the
      // next system, is kept as a measure here but isn't one in the score.
      if (special === 'CAUTIONARY') return []
      const left = numberOf(stack, 'left')
      const right = numberOf(stack, 'right')
      const prefix = special === 'SECOND_HALF' ? 'X' : ''
      return {
        number: `${prefix}${numberBefore + numberOf(stack, 'id')}`,
        left,
        right,
        ...vertical,
        lowestGrade: lowestGrade(symbols, left, right),
        abnormal: parts.some(
          (part) =>
            childrenNamed(part, 'measure')[index]?.attributes.abnormal ===
            'true',
        ),
        fullLength: !expected || !duration || expected === duration,
        repeatOnLeft: repeat?.includes('LEFT') ?? false,
        repeatOnRight: repeat?.includes('RIGHT') ?? false,
      }
    })
  })
}

// From the top line of the system's first staff to the bottom line of its
// last. A skewed scan's lines slope, so each takes its outermost point.
function readTopAndBottom(parts: XmlElement[]): {
  top: number
  bottom: number
} {
  const lines = parts
    .flatMap((part) => childrenNamed(part, 'staff'))
    .flatMap((staff) => childrenNamed(staff, 'lines'))
    .flatMap((staffLines) => childrenNamed(staffLines, 'line'))
  const heights = lines
    .flatMap((line) => descendants(line, 'point'))
    .map((point) => numberOf(point, 'y'))
  return { top: Math.min(...heights), bottom: Math.max(...heights) }
}

function readSymbols(system: XmlElement): GradedSymbol[] {
  const symbols = child(child(system, 'sig'), 'inters')?.children ?? []
  return symbols.flatMap((symbol) => {
    const bounds = child(symbol, 'bounds')
    if (!DECIDING_SYMBOLS.has(symbol.name) || !bounds) return []
    // The grade "in context" counts how a symbol's neighbours support it.
    // One without neighbours has only its own.
    const grade = 'ctx-grade' in symbol.attributes ? 'ctx-grade' : 'grade'
    return {
      center: numberOf(bounds, 'x') + numberOf(bounds, 'w') / 2,
      grade: numberOf(symbol, grade),
    }
  })
}

function lowestGrade(
  symbols: GradedSymbol[],
  left: number,
  right: number,
): number | undefined {
  const grades = symbols
    .filter(({ center }) => center >= left && center < right)
    .map(({ grade }) => grade)
  return grades.length > 0 ? Math.min(...grades) : undefined
}
