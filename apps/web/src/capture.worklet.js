// Runs on the audio thread: hands the microphone's samples to the page
// as they come, with the audio clock's time at the first of each lot,
// until the page sends a message, which ends it.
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
    const [channel] = inputs[0] ?? []
    if (channel) {
      this.port.postMessage({ samples: channel.slice(), time: currentTime })
    }
    return true
  }
}

registerProcessor('capture', Capture)
