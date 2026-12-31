// What the build is called where a person reads it: its commit's name says
// nothing by itself, so its date is said beside it.

const TIME = { hour: 'numeric', minute: '2-digit' } as const

function saidOf(at: number, time?: typeof TIME): string {
  const date = new Date(at * 1000)
  const isThisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(!isThisYear && { year: 'numeric' }),
    ...time,
  })
}

// The day of a time in seconds, where the person is and in their language,
// with its year when that is not this one.
export function dayOf(at: number): string {
  return saidOf(at)
}

// The same with the time, which tells two builds of one day apart.
export function dayAndTimeOf(at: number): string {
  return saidOf(at, TIME)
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
