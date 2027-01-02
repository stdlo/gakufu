// How the score and what stands beside it share the screen: the original pages,
// the list of issues, the fingering window, and the piano's. Each has a place in
// one grid, so no two of them have the same room. The bars stand over and under
// the grid and not in it.

import { isPhoneSized } from './screenSizes.ts'
import type { WindowName } from './windowPlace.ts'

export type Side = 'left' | 'right' | 'bottom'

// What can stand beside the score, in the order it stands in where several share
// a column. The tuner's window and the metronome's only float.
type Thing = 'pages' | 'issues' | WindowName

export type Asked = {
  // The window's own size, in pixels.
  width: number
  height: number
  // Whether the original pages and the list of issues are shown.
  pages: boolean
  issues: boolean
  // Whether the pages are there to be compared with the score, measure by
  // measure.
  comparing: boolean
  // Where the fingering is docked, if it is, and how wide it is at a side.
  fingering: Side | undefined
  fingeringWidth: number
  // Whether the piano is docked, which it is only at the bottom.
  piano: boolean
}

export type Desk = {
  // The grid, as `grid-template` takes it. The score's place is `score`.
  template: string
  // The edge of the screen that each is at.
  at: { pages?: Side | 'top'; issues?: Side } & Partial<
    Record<WindowName, Side>
  >
  // Those with something over them in their column.
  under: Thing[]
  // How wide the columns beside the score are, in pixels.
  widths: { left: number; right: number }
  // The largest that a window is made there by hand, in pixels. The fingering
  // has no width of its own where that is its column's or the screen's.
  most: { width: number | undefined; height: number }
  // Whether the pages and the score take turns in the score's place.
  takesTurns: boolean
}

// The width of the list of issues, and the share of the window that the
// original pages have.
const LIST = 360
const PAGES = 0.42
// The least that a second column leaves the score, and that the pages give way
// to for a fingering window at the right.
const LEAST_SCORE = 600
const LEAST_PAGES = 280

// The most of a height that a window has where it shares it, so that the score,
// or what stands in the column with it, keeps the rest.
const MOST = 'fit-content(60%)'
const MOST_OF_THREE = 'fit-content(40%)'
const MOST_UNDER_PAGES = 'fit-content(35%)'
const HALF = 'fit-content(50%)'
// The most of the screen's height that a window is given by hand, where it
// shares that with one other or with two.
const MOST_BY_HAND = 0.5
const MOST_BY_HAND_OF_THREE = 0.33
const REST = 'minmax(0, 1fr)'
// The height of the pages where a measure on them is compared with the score's,
// and their width on a phone on its side.
const COMPARED = '44%'

type Row = { size: string; areas: string[] }

function gridOf(rows: Row[], columns: string[]): string {
  const lines = rows.map(({ size, areas }) => `'${areas.join(' ')}' ${size}`)
  return `${lines.join(' ')} / ${columns.join(' ')}`
}

// A phone has no room for a column beside the score but on its side. The pages
// and the score take turns in one place beside the list, and the fingering and
// under it the piano are at the bottom.
function onPhone(asked: Asked): Desk {
  const { width, height, pages, issues, fingering, piano, comparing } = asked
  const isLow = height <= 500
  const takesTurns = pages && issues
  const isBeside = isLow && (width > 800 || takesTurns)
  const hasPagesBeside = isLow && (width > 800 || comparing)
  const at: Desk['at'] = {
    ...(pages && { pages: hasPagesBeside ? 'left' : 'top' }),
    ...(issues && { issues: isBeside ? 'right' : 'bottom' }),
    ...(fingering && { fingering: 'bottom' }),
    ...(piano && { piano: 'bottom' }),
  }
  const hasColumn = pages && !takesTurns && at.pages === 'left'
  const middle = [
    ...(hasColumn ? ['pages'] : []),
    'score',
    ...(at.issues === 'right' ? ['issues'] : []),
  ]
  const across = (area: Thing, size: string): Row => ({
    size,
    areas: middle.map(() => area),
  })
  const list = takesTurns ? '42%' : `${LIST}px`
  const alone = isLow ? MOST : HALF
  const most = at.pages === 'top' ? MOST_UNDER_PAGES : alone
  return {
    template: gridOf(
      [
        ...(at.pages === 'top' && !takesTurns
          ? [across('pages', comparing ? COMPARED : '38%')]
          : []),
        { size: REST, areas: middle },
        ...(at.issues === 'bottom' ? [across('issues', '42%')] : []),
        ...(fingering ? [across('fingering', most)] : []),
        ...(piano ? [across('piano', 'auto')] : []),
      ],
      [
        ...(hasColumn ? [comparing ? COMPARED : '42%'] : []),
        REST,
        ...(at.issues === 'right' ? [list] : []),
      ],
    ),
    at,
    under: [],
    widths: { left: 0, right: 0 },
    most: { width: undefined, height: height * MOST_BY_HAND },
    takesTurns,
  }
}

// The rule. The pages stand at the left, the list at the right, and the
// fingering at the side or the bottom it was given. The bottom is as wide as the
// screen, and the piano is the last thing there. A second column that would
// leave the score too narrow joins the one at the left, but the pages first give
// way to a fingering window at the right. Pages that are compared with the score
// are over all of these, so that a measure is right over the same in the score.
export function arrange(asked: Asked): Desk {
  const { width, height, issues, piano, comparing } = asked
  const pages = asked.pages && !comparing
  const { fingering, fingeringWidth } = asked
  if (isPhoneSized(width, height)) return onPhone(asked)
  const room = width - LEAST_SCORE
  const isAtRight =
    fingering === 'right' && (!pages || room - fingeringWidth >= LEAST_PAGES)
  const isAtLeft =
    fingering !== undefined && !isAtRight && fingering !== 'bottom'
  const pagesWidth = Math.min(
    width * PAGES,
    isAtRight ? room - fingeringWidth : width,
  )
  const ownWidth = isAtLeft ? fingeringWidth : 0
  const leftWidth = Math.round(pages ? pagesWidth : ownWidth)
  const rightWidth = isAtRight ? fingeringWidth : LIST
  const joinsLeft = leftWidth > 0 && leftWidth + rightWidth > room

  const left: Thing[] = [
    ...(pages ? (['pages'] as const) : []),
    ...(issues && joinsLeft ? (['issues'] as const) : []),
    ...(isAtLeft ? (['fingering'] as const) : []),
  ]
  const right: Thing[] = [
    ...(issues && !joinsLeft ? (['issues'] as const) : []),
    ...(isAtRight ? (['fingering'] as const) : []),
  ]
  // One of the two at most has several, and the other goes past all of them.
  const several = left.length > 1 ? left : right
  const most = several.length > 2 ? MOST_OF_THREE : MOST
  const isShared = several.length > 1
  const rows = (isShared ? several : [undefined]).map((thing, row) => ({
    size: isShared && thing === 'fingering' ? most : REST,
    areas: [
      ...(left.length > 0 ? [left[row] ?? left[0] ?? '.'] : []),
      'score',
      ...(right.length > 0 ? [right[row] ?? right[0] ?? '.'] : []),
    ],
  }))
  const columns = [
    ...(left.length > 0 ? [`${leftWidth}px`] : []),
    REST,
    ...(right.length > 0 ? [`${rightWidth}px`] : []),
  ]
  // No wider than leaves it at the side it was given.
  const beside = isAtRight && pages ? room - LEAST_PAGES : width
  const hasOwnWidth = isAtRight || (isAtLeft && !pages)
  const mostWidth = hasOwnWidth
    ? Math.min(Math.floor(width / 2), beside)
    : undefined
  const foot: Thing[] = [
    ...(fingering === 'bottom' ? (['fingering'] as const) : []),
    ...(piano ? (['piano'] as const) : []),
  ]
  const mostOfFoot = foot.length > 1 ? MOST_OF_THREE : MOST
  const isOfThree = several.length > 2 || foot.length > 1
  return {
    template: gridOf(
      [
        ...(comparing
          ? [{ size: COMPARED, areas: columns.map(() => 'pages') }]
          : []),
        ...rows,
        ...foot.map((thing) => ({
          size: mostOfFoot,
          areas: columns.map(() => thing),
        })),
      ],
      columns,
    ),
    at: {
      ...(comparing && { pages: 'top' }),
      ...Object.fromEntries(left.map((thing) => [thing, 'left'])),
      ...Object.fromEntries(right.map((thing) => [thing, 'right'])),
      ...Object.fromEntries(foot.map((thing) => [thing, 'bottom'])),
    },
    under: [...left.slice(1), ...right.slice(1)],
    widths: { left: leftWidth, right: rightWidth },
    most: {
      width: mostWidth,
      height: height * (isOfThree ? MOST_BY_HAND_OF_THREE : MOST_BY_HAND),
    },
    takesTurns: false,
  }
}
