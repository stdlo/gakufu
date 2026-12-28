import { Component, type ReactNode } from 'react'

// What stands in for the app when drawing it fails, in place of a blank page.
// The app is gone by then, and leaving it has saved the open score, or has
// handed it over as a file when the browser refused to store it.
export class Failure extends Component<
  { children: ReactNode },
  { hasFailed: boolean }
> {
  override state = { hasFailed: false }

  static getDerivedStateFromError() {
    return { hasFailed: true }
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <main className="failure" role="alert">
        <h1>Gakufu has stopped</h1>
        <p>
          Something went wrong in showing this page. Your score is saved as you
          left it, or is in your downloads if the browser refused to store it.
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
