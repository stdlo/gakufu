import { useState, type ComponentType } from 'react'
import { loadBringTabSteps } from './lazy.ts'

// How to bring a tab from its own page, whose steps are fetched when it is
// first opened.
export function BringTab() {
  const [opened, setOpened] = useState<{ Steps: ComponentType }>()
  const [problem, setProblem] = useState<string>()

  function load() {
    setProblem(undefined)
    loadBringTabSteps().then(
      (Steps) => setOpened({ Steps }),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }

  return (
    <details
      className="how-to"
      onToggle={(event) => {
        if (event.currentTarget.open && !opened) load()
      }}
    >
      <summary>Bring a tab from its page</summary>
      {opened && <opened.Steps />}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </details>
  )
}
