// The microphone's sound, for hearing one line played into it. Nothing
// it hears is kept or sent anywhere: the samples are handed on as they
// come and dropped.

// The build keeps the worklet a file of its own, which every browser
// loads; a file this small would otherwise be folded into the script.
import captureUrl from './capture.worklet.js?url&no-inline'

const DELAY_KEY = 'gakufu.microphoneDelay'

export function hasMicrophone(): boolean {
  return 'mediaDevices' in navigator && 'audioWorklet' in AudioContext.prototype
}

// The seconds between the speakers playing a sound and the microphone
// hearing it, as last measured on this device.
export function storedDelay(): number | undefined {
  try {
    const stored = Number(localStorage.getItem(DELAY_KEY) ?? NaN)
    return Number.isFinite(stored) ? stored : undefined
  } catch {
    return undefined
  }
}

// Keeps a measured delay, or with none forgets the one kept.
export function keepDelay(seconds: number | undefined): void {
  try {
    if (seconds === undefined) localStorage.removeItem(DELAY_KEY)
    else localStorage.setItem(DELAY_KEY, String(seconds))
  } catch {
    // A browser that blocks a site's data measures again next time.
  }
}

// Opens the microphone, which the browser asks the owner about, and
// calls back with its samples and the audio clock's time at the first
// of them. Rejects when the owner or the browser refuses.
export async function openMicrophone(
  context: AudioContext,
  onSamples: (samples: Float32Array, time: number) => void,
): Promise<{ stop: () => void }> {
  // The browser's own clean-up is made for speech, and bends or gates
  // the sound of an instrument.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })
  const stop = () => {
    for (const track of stream.getTracks()) track.stop()
  }
  try {
    await context.audioWorklet.addModule(captureUrl)
  } catch (error) {
    stop()
    throw error
  }
  const source = new MediaStreamAudioSourceNode(context, {
    mediaStream: stream,
  })
  const capture = new AudioWorkletNode(context, 'capture', {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: 'explicit',
  })
  capture.port.onmessage = ({
    data,
  }: MessageEvent<{ samples: Float32Array; time: number }>) =>
    onSamples(data.samples, data.time)
  source.connect(capture)
  return {
    stop: () => {
      source.disconnect()
      capture.port.close()
      stop()
    },
  }
}
