// Where the code that Gakufu is made of is, with its manual.
export const SOURCE = 'https://github.com/stdlo/gakufu'

// The way to the code that Gakufu is made of.
export function SourceLink() {
  return (
    <a
      href={SOURCE}
      target="_blank"
      rel="noopener"
      aria-description="Gakufu’s source"
    >
      GitHub
    </a>
  )
}
