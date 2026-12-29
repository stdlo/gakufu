import { Component, type ReactNode } from 'react'
import { isUnkept } from './store.ts'

// What stands in for the app when drawing it fails, in place of a blank page.
// The app is gone by then, and leaving it has saved the open score, or has
// handed it over as a file when the browser refused to store it.
export class Failure extends Component<
  { children: ReactNode },
  { hasFailed: boolean; wasUnkept: boolean }
> {
  override state = { hasFailed: false, wasUnkept: false }

  static getDerivedStateFromError() {
    return { hasFailed: true, wasUnkept: isUnkept() }
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <main className="failure" role="alert">
        <h1>Gakufu has stopped</h1>
        <p>
          Something went wrong in showing this page.{' '}
          {this.state.wasUnkept
            ? 'The score is from a link and is not saved here. The link still has it.'
            : 'Your score is saved as you left it, or is in your downloads if the browser refused to store it.'}
        </p>
        <button className="primary" onClick={() => location.reload()}>
          Reload the page
        </button>
        <button
          onClick={() => {
            location.hash = '#/'
            location.reload()
          }}
        >
          Go to the library
        </button>
      </main>
    )
  }
}
