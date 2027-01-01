import { useState, type ReactNode } from 'react'

// Something that opens where it stands, whose inside is fetched when it is
// first opened.
export function FetchedDetails<Part extends object>(props: {
  summary: string
  className?: string
  load: () => Promise<Part>
  children: (part: Part) => ReactNode
}) {
  const [opened, setOpened] = useState<{ part: Part }>()
  const [problem, setProblem] = useState<string>()

  function load() {
    setProblem(undefined)
    props.load().then(
      (part) => setOpened({ part }),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }

  return (
    <details
      className={props.className}
      onToggle={(event) => {
        if (event.currentTarget.open && !opened) load()
      }}
    >
      <summary>{props.summary}</summary>
      {opened && props.children(opened.part)}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </details>
  )
}
