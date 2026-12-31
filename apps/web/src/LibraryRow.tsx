import { pagesInWords } from './book/inWords.ts'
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

// What a score of the library is, in a few facts.
export function factsOf(listed: Listed): string[] {
  const { pages = 0, song, instruments, measures } = listed
  if (song) return [song.artist ? `Song by ${song.artist}` : 'Song']
  if (!isOfNotes(listed)) return [pagesInWords(pages)]
  return [
    instruments.map((name) => INSTRUMENT_NAMES[name]).join(', '),
    `${measures} ${measures === 1 ? 'measure' : 'measures'}`,
  ]
}

// What a row of the library shows: a sign for what kind of thing it is, what it
// is called, and a line of facts about it, which ends with a day where the
// library goes by one.
export function RowText(props: {
  sign: IconName
  name: string
  facts: (string | false | undefined)[]
  time?: number | undefined
  // Whether a place has it as it is here.
  isKept?: boolean | undefined
}) {
  const { time } = props
  const facts = props.facts.filter(Boolean).join(' · ')
  return (
    <>
      <Icon name={props.sign} />
      <span className="title">{props.name}</span>
      <span className="detail">
        <span className="facts">{facts}</span>
        {time !== undefined && <span>{` · ${dayOf(time)}`}</span>}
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
  facts: (string | false | undefined)[]
  isKept?: boolean | undefined
}) {
  const { face, sign, facts, isKept } = props
  return (
    <a
      href={face.address}
      // The second click of a double click on a menu's item falls on the row
      // the menu was over.
      onClick={(event) => {
        if (event.detail > 1) event.preventDefault()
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
