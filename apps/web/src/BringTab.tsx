import { FetchedDetails } from './FetchedDetails.tsx'
import { loadBringTabSteps } from './lazy.ts'

// How to bring a tab from its own page.
export function BringTab() {
  return (
    <FetchedDetails
      summary="Bring a tab from its page"
      className="how-to"
      load={loadBringTabSteps}
    >
      {(Steps) => <Steps />}
    </FetchedDetails>
  )
}
