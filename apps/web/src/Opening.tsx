import { Icon } from './icons.tsx'

// What stands in the editor's place while a score is opened: on a slow
// first visit the editor is still to be fetched. It has the top bar's way
// back to the library, and the score's title once that is read.
export function Opening({ title }: { title: string | undefined }) {
  return (
    <div className="editor opening">
      <header className="bar top">
        <a
          className="tool"
          href="#/"
          aria-label="Back to the library"
          title="Library"
        >
          <Icon name="back" />
        </a>
        <div className="score-name">
          {title && <h1 title={title}>{title}</h1>}
        </div>
      </header>
      <div className="sheet" />
      <footer className="status" role="status">
        Opening the score.
      </footer>
    </div>
  )
}
