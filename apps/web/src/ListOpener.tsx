import { useEffect, useState } from 'react'
import { loadListPage } from './lazy.ts'

type Page = Awaited<ReturnType<typeof loadListPage>>

// Opens a list's own page, once that is fetched.
export function ListOpener(props: { id: string }) {
  const [opened, setOpened] = useState<{ Page: Page }>()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    loadListPage().then(
      (Page) => setOpened({ Page }),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [])

  if (opened) return <opened.Page id={props.id} />
  if (!problem) return null
  return (
    <main className="library">
      <p className="problem" role="alert">
        {problem}
      </p>
      <a href="#/">Back to the library</a>
    </main>
  )
}
