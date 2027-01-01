import type { ImportReport } from '@gakufu/core'
import { useState } from 'react'
import { loadPages } from './lazy.ts'
import { ReadInPage } from './ReadInPage.tsx'

type Pages = Awaited<ReturnType<typeof loadPages>>

// What is done with a PDF, or photos of its pages, that was chosen: its notes
// are read in the page itself, or its pages are kept as they are. Neither
// needs anything else.
export function ImportPdf(props: {
  files: File[]
  onImported: (id: string, report: ImportReport) => void
}) {
  const { files } = props
  // Which pages are to be kept, and what keeps them, while that is under way.
  const [kept, setKept] = useState<{
    pages: string
    KeepPages: Pages['KeepPages']
  }>()
  const [problem, setProblem] = useState<string>()

  async function keepPages(pages: string) {
    setProblem(undefined)
    try {
      const { KeepPages } = await loadPages()
      setKept({ pages, KeepPages })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  // The form stays, out of sight, so that what was typed in it is still there
  // if the pages are not kept.
  return (
    <>
      {kept && (
        <kept.KeepPages
          files={files}
          pages={kept.pages}
          onLeft={(why) => {
            setProblem(why)
            setKept(undefined)
          }}
        />
      )}
      <div className="import-pdf how-to" hidden={kept !== undefined}>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <ReadInPage
          files={files}
          onImported={props.onImported}
          onKeepPages={(pages) => void keepPages(pages)}
        />
      </div>
    </>
  )
}
