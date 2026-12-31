import { Icon } from './icons.tsx'

// Where the way back goes for a score read in a list: to the list, by its name.
// From any other, and from a piece of a book, it goes to the library.
export type Back = { to: string; name: string } | undefined

// The way back from the score, to its list or else to the library.
export function BackLink({ back }: { back: Back }) {
  return (
    <a
      className="tool"
      href={back?.to ?? '#/'}
      aria-label={back ? 'Back to the list' : 'Back to the library'}
      title={back?.name ?? 'Library'}
    >
      <Icon name="back" />
    </a>
  )
}
