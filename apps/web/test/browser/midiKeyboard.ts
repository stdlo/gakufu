// Stands a MIDI keyboard in for the one the test browser lacks, and
// notes what the page asks the browser for and the clicks it plays.
export function midiKeyboard(): void {
  const keyboard = (name: string, isInUse = false) =>
    Object.assign(new EventTarget(), {
      id: name,
      name,
      state: 'connected',
      open: () =>
        isInUse
          ? Promise.reject(new DOMException('In use', 'InvalidAccessError'))
          : Promise.resolve(),
    })
  const keys = keyboard('Test Keys')
  // A MIDI message, stamped as sent at a time of the page's clock if one
  // is given.
  const message = (bytes: number[], sent?: number) => {
    const event = new Event('midimessage')
    Object.defineProperty(event, 'data', { value: new Uint8Array(bytes) })
    if (sent !== undefined) {
      Object.defineProperty(event, 'timeStamp', { value: sent })
    }
    return event
  }
  const inputs = new Map([[keys.id, keys]])
  const access = Object.assign(new EventTarget(), { inputs })
  const standIn: Window['standIn'] = {
    asked: [],
    audio: undefined,
    clicks: [],
    unplug(name = keys.id) {
      const pulled = inputs.get(name)
      if (!pulled) return
      pulled.state = 'disconnected'
      inputs.delete(name)
      const change = new Event('statechange')
      Object.defineProperty(change, 'port', { value: pulled })
      access.dispatchEvent(change)
    },
    plug: (name, isInUse) => inputs.set(name, keyboard(name, isInUse)),
    allow: () => undefined,
    play: () => undefined,
    strike: () => undefined,
    holdsTranscribing: false,
    transcribe: () => undefined,
    tracks: [],
    speakers: '',
    send(bytes, time) {
      const stamp = standIn.audio?.getOutputTimestamp()
      if (time === undefined || !stamp) {
        keys.dispatchEvent(message(bytes))
        return
      }
      const { contextTime = 0, performanceTime = 0 } = stamp
      keys.dispatchEvent(
        message(bytes, performanceTime + (time - contextTime) * 1000),
      )
    },
    sendLater(bytes, milliseconds) {
      keys.dispatchEvent(message(bytes, performance.now() + milliseconds))
    },
  }
  window.standIn = standIn
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: () => {
      standIn.asked.push('midi')
      return Promise.resolve(access)
    },
  })
  // The user has not yet been asked about anything.
  Object.defineProperty(Permissions.prototype, 'query', {
    value: () => Promise.resolve({ state: 'prompt' }),
  })
  const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
    navigator.mediaDevices,
  )
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: (constraints: MediaStreamConstraints) => {
      standIn.asked.push('microphone')
      return getUserMedia(constraints)
    },
  })
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options)
      standIn.audio = this
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startNoted(when = 0) {
    standIn.clicks.push({ rate: this.playbackRate.value, time: when })
    start.call(this, when)
  }
}
