import { goBack } from './goingBack.ts'
import { Icon } from './icons.tsx'

// Where the way back goes for a score read in a list: to the list, by its name.
// From any other, and from a piece of a book, it goes to the library.
export type Back = { to: string; name: string } | undefined

// The way back from the score, to its list or else to the library, with the
// name of where it goes.
export function BackLink({ back }: { back: Back }) {
  const name = back?.name ?? 'Library'
  return (
    <a
      className="tool way-back"
      href={back?.to ?? '#/'}
      aria-label={back ? `Back to the list, ${name}` : 'Back to the library'}
      title={name}
      onClick={goBack}
    >
      <Icon name="back" />
      <span>{name}</span>
    </a>
  )
}
