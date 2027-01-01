import { Icon } from './icons.tsx'

// Where the code that Gakufu is made of is, with its manual.
export const SOURCE = 'https://github.com/stdlo/gakufu'

// The way to the code that Gakufu is made of, as a row of Options.
export function SourceLink() {
  return (
    <a
      className="setting"
      href={SOURCE}
      target="_blank"
      rel="noopener"
      aria-description="Gakufu’s source"
    >
      <span>Source</span>
      <Icon name="leaves" />
    </a>
  )
}
