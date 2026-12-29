// Runs on the audio thread: hands the microphone's samples to the page
// as they come, with the audio clock's time at the first of each lot,
// until the page sends a message, which ends it.

// How many samples the browser hands over at a time.
const BLOCK = 128

class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.isEnded = false
    this.port.onmessage = () => {
      this.isEnded = true
    }
  }

  process(inputs) {
    if (this.isEnded) return false
    // Firefox hands over no channel while the microphone is silent. The
    // page tells the time of a sound by counting the samples before it,
    // so silence is handed on as samples too.
    const [channel] = inputs[0] ?? []
    this.port.postMessage({
      samples: channel ? channel.slice() : new Float32Array(BLOCK),
      time: currentTime,
    })
    return true
  }
}

registerProcessor('capture', Capture)
