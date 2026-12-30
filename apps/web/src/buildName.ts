// What the build is called where a person reads it: its commit's name says
// nothing by itself, so its date is said beside it.

const DAY = { month: 'short', day: 'numeric' } as const

// The day of a time in seconds, where the person is and in their language,
// with its year when that is not this one.
export function dayOf(at: number): string {
  const date = new Date(at * 1000)
  const isThisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, {
    ...DAY,
    ...(!isThisYear && { year: 'numeric' }),
  })
}

// The same with the time, which tells two builds of one day apart.
export function dayAndTimeOf(at: number): string {
  const time = { hour: 'numeric', minute: '2-digit' } as const
  return new Date(at * 1000).toLocaleString(undefined, { ...DAY, ...time })
}

// The same in numbers alone, always with the year, for where there is no room
// for words.
function shortDayOf(at: number): string {
  return new Date(at * 1000).toLocaleDateString(undefined, {
    year: '2-digit',
    month: 'numeric',
    day: 'numeric',
  })
}

// A build made outside git has no date.
const BUILD_DAY = __BUILD_DATE__ === null ? undefined : dayOf(__BUILD_DATE__)

export const BUILD_SHORT_DAY =
  __BUILD_DATE__ === null ? undefined : shortDayOf(__BUILD_DATE__)

export const BUILD_NAME = [__BUILD__, BUILD_DAY].filter(Boolean).join(', ')
