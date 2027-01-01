import type { ImportReport } from '@gakufu/core'
import { useState } from 'react'
import { FetchedDetails } from './FetchedDetails.tsx'
import { loadPages, loadReadElsewhere } from './lazy.ts'
import { ReadInPage } from './ReadInPage.tsx'

type Pages = Awaited<ReturnType<typeof loadPages>>

// The ways to turn a PDF into a score: read in the page itself, or its pages
// kept as they are, which need nothing else; read with a script that runs on
// one's own computer; and with the import service, for someone who runs one.
export function ImportPdf(props: {
  onImported: (id: string, report: ImportReport) => void
  onChooseFiles: () => void
}) {
  // What was chosen to be kept as pages, and what keeps it, while that is
  // under way.
  const [chosen, setChosen] = useState<{
    files: File[]
    pages: string
    KeepPages: Pages['KeepPages']
  }>()
  const [problem, setProblem] = useState<string>()

  async function keepPages(files: File[], pages: string) {
    setProblem(undefined)
    try {
      const { KeepPages } = await loadPages()
      setChosen({ files, pages, KeepPages })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  // The form stays, out of sight, so that the files are still chosen if they
  // are not kept.
  return (
    <>
      {chosen && (
        <chosen.KeepPages
          files={chosen.files}
          pages={chosen.pages}
          onLeft={(why) => {
            setProblem(why)
            setChosen(undefined)
          }}
        />
      )}
      <div className="import-pdf how-to" hidden={chosen !== undefined}>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <ReadInPage
          onImported={props.onImported}
          onKeepPages={(files, pages) => void keepPages(files, pages)}
        />
        <FetchedDetails
          summary="A script, for lyrics too"
          load={loadReadElsewhere}
        >
          {(ReadElsewhere) => (
            <ReadElsewhere
              onImported={props.onImported}
              onChooseFiles={props.onChooseFiles}
            />
          )}
        </FetchedDetails>
      </div>
    </>
  )
}
