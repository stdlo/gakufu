// How the score and what stands beside it share the screen: the original pages,
// the fingering window, and the piano's. Each has a place in
// one grid, so no two of them have the same room. The bars stand over and under
// the grid and not in it.

import { isPhoneSized } from './screenSizes.ts'
import type { WindowName } from './windowPlace.ts'

export type Side = 'left' | 'right' | 'bottom'

// What can stand beside the score, in the order it stands in where several share
// a column. The tuner's window and the metronome's only float.
type Thing = 'pages' | WindowName

export type Asked = {
  // The window's own size, in pixels.
  width: number
  height: number
  // Whether the original pages are shown.
  pages: boolean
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
  at: { pages?: Side | 'top' } & Partial<Record<WindowName, Side>>
  // Those with something over them in their column.
  under: Thing[]
  // How wide the columns beside the score are, in pixels.
  widths: { left: number; right: number }
  // The largest that a window is made there by hand, in pixels. The fingering
  // has no width of its own where that is its column's or the screen's.
  most: { width: number | undefined; height: number }
}

// The share of the window that the original pages have.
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

type Row = { size: string; areas: string[] }

function gridOf(rows: Row[], columns: string[]): string {
  const lines = rows.map(({ size, areas }) => `'${areas.join(' ')}' ${size}`)
  return `${lines.join(' ')} / ${columns.join(' ')}`
}

// A phone has room for a column beside the score only on its side, where the
// pages have it. The fingering and under it the piano are at the bottom.
function onPhone(asked: Asked): Desk {
  const { width, height, pages, fingering, piano } = asked
  const isLow = height <= 500
  const hasColumn = pages && isLow && width > 800
  const isOver = pages && !hasColumn
  const middle = [...(hasColumn ? ['pages'] : []), 'score']
  const across = (area: Thing, size: string): Row => ({
    size,
    areas: middle.map(() => area),
  })
  const alone = isLow ? MOST : HALF
  return {
    template: gridOf(
      [
        ...(isOver ? [across('pages', '38%')] : []),
        { size: REST, areas: middle },
        ...(fingering
          ? [across('fingering', isOver ? MOST_UNDER_PAGES : alone)]
          : []),
        ...(piano ? [across('piano', 'auto')] : []),
      ],
      [...(hasColumn ? ['42%'] : []), REST],
    ),
    at: {
      ...(pages && { pages: hasColumn ? 'left' : 'top' }),
      ...(fingering && { fingering: 'bottom' }),
      ...(piano && { piano: 'bottom' }),
    },
    under: [],
    widths: { left: 0, right: 0 },
    most: { width: undefined, height: height * MOST_BY_HAND },
  }
}

// The rule. The pages stand at the left, and the fingering at the side or the
// bottom it was given, under the pages where that is their side. The pages give way
// to a fingering window at the right as far as they can. The bottom is as wide as
// the screen, and the piano is the last thing there.
export function arrange(asked: Asked): Desk {
  const { width, height, pages, fingering, fingeringWidth, piano } = asked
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
  const left = Math.round(pages ? pagesWidth : ownWidth)
  const right = isAtRight ? fingeringWidth : 0

  const atLeft: Thing[] = [
    ...(pages ? (['pages'] as const) : []),
    ...(isAtLeft ? (['fingering'] as const) : []),
  ]
  const isShared = atLeft.length > 1
  const rows = (isShared ? atLeft : [atLeft[0]]).map((thing) => ({
    size: isShared && thing === 'fingering' ? MOST : REST,
    areas: [
      ...(thing ? [thing] : []),
      'score',
      ...(isAtRight ? ['fingering'] : []),
    ],
  }))
  const columns = [
    ...(atLeft.length > 0 ? [`${left}px`] : []),
    REST,
    ...(isAtRight ? [`${right}px`] : []),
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
  return {
    template: gridOf(
      [
        ...rows,
        ...foot.map((thing) => ({
          size: mostOfFoot,
          areas: columns.map(() => thing),
        })),
      ],
      columns,
    ),
    at: {
      ...Object.fromEntries(atLeft.map((thing) => [thing, 'left'])),
      ...(isAtRight && { fingering: 'right' }),
      ...Object.fromEntries(foot.map((thing) => [thing, 'bottom'])),
    },
    under: atLeft.slice(1),
    widths: { left, right },
    most: {
      width: mostWidth,
      height: height * (foot.length > 1 ? MOST_BY_HAND_OF_THREE : MOST_BY_HAND),
    },
  }
}
