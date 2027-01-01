import { pagesInWords } from './book/inWords.ts'
import { TRUE_COPY } from './comparedWords.ts'
import { Icon, type IconName } from './icons.tsx'
import { INSTRUMENT_NAMES } from './instrument.ts'
import { listAddress } from './lists.ts'
import { KeptMark } from './Place.tsx'
import type { ScoreShown } from './shelf.ts'
import { isOfNotes, type Listed } from './stored.ts'

const DAY = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
})
const DAY_AND_YEAR = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

// The day a row was last opened or added, as near as one goes by it.
function dayOf(time: number): string {
  const then = new Date(time)
  const daysAgo = (days: number) => {
    const day = new Date()
    day.setDate(day.getDate() - days)
    return day
  }
  if (then.toDateString() === daysAgo(0).toDateString()) return 'Today'
  if (then.toDateString() === daysAgo(1).toDateString()) return 'Yesterday'
  const isThisYear = then.getFullYear() === new Date().getFullYear()
  return (isThisYear ? DAY : DAY_AND_YEAR).format(then)
}

// The sign of what kind of thing a score of the library is: a song, pages, or
// music for the one instrument it has, and a note where it has several.
export function signOf({ pages, song, instruments }: Listed): IconName {
  if (song) return 'song'
  if (pages !== undefined) return 'sheet'
  const [first = 'note', ...others] = new Set<IconName>(instruments)
  return others.length > 0 ? 'note' : first
}

// That none is left says that a person settled each, and not that every note is
// as it is printed.
function issuesLeft(count: number): string {
  if (count === 0) return 'No issues left'
  return count === 1 ? '1 issue' : `${count} issues`
}

// How many measures a score has, and of one with original pages, for whoever is
// offered to compare it with them, how many are compared.
function measuresOf(
  { measures, compared = 0, hasPages }: Listed,
  isCompareOffered: boolean,
): string[] {
  const all = `${measures} ${measures === 1 ? 'measure' : 'measures'}`
  if (!hasPages || !isCompareOffered) return [all]
  // What is said last is cut short on a phone.
  return compared === measures
    ? [TRUE_COPY, all]
    : [`${compared} of ${measures} compared`]
}

// What a score of the library is, in a few facts.
export function factsOf(listed: Listed, isCompareOffered = false): string[] {
  const { pages = 0, song, instruments, issues } = listed
  if (song) return [song.artist ? `Song by ${song.artist}` : 'Song']
  if (!isOfNotes(listed)) return [pagesInWords(pages)]
  return [
    instruments.map((name) => INSTRUMENT_NAMES[name]).join(', '),
    ...measuresOf(listed, isCompareOffered),
    ...(typeof issues === 'number' ? [issuesLeft(issues)] : []),
  ]
}

type Words = {
  name: string
  facts: readonly (string | false | undefined)[]
  time?: number | undefined
  // When it goes by itself, for what is in the trash.
  goes?: string
  // Whether a place has it as it is here.
  isKept?: boolean | undefined
}

// What a row of the library shows: a sign for what kind of thing it is, and its
// words.
export function RowText(props: Words & { sign: IconName }) {
  const { sign, ...words } = props
  return (
    <>
      <Icon name={sign} />
      <RowWords {...words} />
    </>
  )
}

// What a thing in a row is called, and a line of facts about it, which ends with
// a day where the library or the trash goes by one.
export function RowWords(props: Words) {
  const { time, goes } = props
  const facts = props.facts.filter(Boolean).join(' · ')
  return (
    <>
      <span className="title">{props.name}</span>
      <span className="detail">
        <span className="facts">{facts}</span>
        {time !== undefined && <span>{` · ${dayOf(time)}`}</span>}
        {goes && <span>{` · ${goes}`}</span>}
        {props.isKept && <KeptMark />}
      </span>
    </>
  )
}

// How the row of a score shows it, where it stands.
export type Face = {
  name: string
  // Where it opens.
  address: string
  // The book it was found in, for one that stands outside of it.
  book?: string | undefined
  time?: number | undefined
}

// A piece of a book opens in the book, with the ways to the one before and the
// next. All of the book's pages together are no piece of it.
export function addressIn({ listed, book }: ScoreShown): string {
  return book?.scores.includes(listed.id)
    ? listAddress(book.id, listed.id)
    : `#/score/${encodeURIComponent(listed.id)}`
}

// The part of a score's row that opens it.
export function RowLink(props: {
  face: Face
  sign: IconName
  facts: readonly (string | false | undefined)[]
  isKept?: boolean | undefined
  // Done before it opens.
  onOpen?: () => void
}) {
  const { face, sign, facts, isKept } = props
  return (
    <a
      href={face.address}
      // The second click of a double click on a menu's item falls on the row
      // the menu was over.
      onClick={(event) => {
        if (event.detail > 1) event.preventDefault()
        else props.onOpen?.()
      }}
    >
      <RowText
        sign={sign}
        name={face.name}
        facts={[face.book, ...facts]}
        time={face.time}
        isKept={isKept}
      />
    </a>
  )
}
