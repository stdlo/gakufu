// A sound output that a test can break as an iPhone's breaks, which no
// browser on a computer does by itself.

export type Breakage =
  // It is stopped, and asking it to run is never answered.
  | 'unanswering'
  // It says that it runs, and so does asking it, while its clock stands
  // still.
  | 'still'
  // Another app has the sound.
  | 'interrupted'
  // The browser closed it.
  | 'closed'

declare global {
  interface Window {
    sound: {
      // How many outputs the page has opened, and has open now.
      opened: number
      open: number
      // How many times one has been asked to run.
      asked: number
      // Breaks the page's output, or the first one where it has none yet.
      breakAs: (breakage: Breakage) => void
      // Gives the sound back after an interruption.
      giveBack: () => void
      // Whether each output opened from now on is broken like the last.
      breaksAll: boolean
    }
  }
}

// To run in the page before the app does.
export function breakableSound(): void {
  let current: Pick<Window['sound'], 'breakAs' | 'giveBack'> | undefined
  // The breakage of an output that is still open. As in WebKit, whose
  // contexts share one output, it is that of one opened beside it too.
  let shared: Breakage | undefined

  class BreakableContext extends AudioContext {
    breakage: Breakage | undefined
    #stoodAt = 0

    constructor(options?: AudioContextOptions) {
      super(options)
      current = {
        breakAs: (as) => this.breakAs(as),
        giveBack: () => this.giveBack(),
      }
      window.sound.opened += 1
      window.sound.open += 1
      if (shared) this.breakAs(shared)
    }

    breakAs(breakage: Breakage): void {
      this.#stoodAt = super.currentTime
      if (breakage === 'closed') {
        void this.close()
        return
      }
      this.breakage = breakage
      shared = breakage
      void super.suspend()
      this.dispatchEvent(new Event('statechange'))
    }

    giveBack(): void {
      this.breakage = undefined
      shared = undefined
      void super.resume()
    }

    override get state(): AudioContextState {
      if (!this.breakage) return super.state
      if (this.breakage === 'still') return 'running'
      return this.breakage === 'interrupted' ? 'interrupted' : 'suspended'
    }

    override get currentTime(): number {
      return this.breakage ? this.#stoodAt : super.currentTime
    }

    override resume(): Promise<void> {
      window.sound.asked += 1
      if (!this.breakage) return super.resume()
      return this.breakage === 'still'
        ? Promise.resolve()
        : new Promise(() => undefined)
    }

    override close(): Promise<void> {
      this.breakage = undefined
      if (!window.sound.breaksAll) shared = undefined
      window.sound.open -= 1
      return super.close()
    }
  }

  window.sound = {
    opened: 0,
    open: 0,
    asked: 0,
    breakAs(breakage) {
      if (current) current.breakAs(breakage)
      else shared = breakage
    },
    giveBack: () => current?.giveBack(),
    breaksAll: false,
  }
  window.AudioContext = BreakableContext
}
