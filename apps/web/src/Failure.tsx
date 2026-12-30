import { Component, type ReactNode } from 'react'
import { isUnkept } from './unkept.ts'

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
          This page failed to show.{' '}
          {this.state.wasUnkept
            ? 'Not saved here. The link still has it.'
            : 'Your score is saved, or is in your downloads.'}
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
