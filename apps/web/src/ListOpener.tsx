import { useEffect, useState, type ComponentType } from 'react'
import { loadListPage } from './lazy.ts'

// Opens a list's own page, once that is fetched.
export function ListOpener(props: { id: string }) {
  const [ListPage, setListPage] = useState<ComponentType<{ id: string }>>()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    loadListPage().then(
      (Fetched) => setListPage(() => Fetched),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [])

  if (ListPage) return <ListPage id={props.id} />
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
