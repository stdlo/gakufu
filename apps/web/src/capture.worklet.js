// Runs on the audio thread: hands the microphone's samples to the page
// as they come, with the audio clock's time at the first of each lot.
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const [channel] = inputs[0] ?? []
    if (channel) {
      this.port.postMessage({ samples: channel.slice(), time: currentTime })
    }
    return true
  }
}

registerProcessor('capture', Capture)
