// The camera, for a code that another device shows. What it sees is looked
// at in this page and nowhere else, and none of it is kept.

import decodeQR from 'qr/decode.js'

// How long between two looks, in milliseconds: often enough to feel at once,
// and seldom enough to leave a phone cool.
const LOOK_EVERY = 100

// What the picture of a code says, or nothing where the camera sees none.
function textIn(image: ImageData): string | undefined {
  try {
    return decodeQR(image)
  } catch {
    // It throws for every image with no code in it, which most are.
    return undefined
  }
}

// Opens the camera, which the browser asks the user about, shows what it
// sees in `video`, and resolves with the first code that `read` makes
// something of. The camera is let go at once then, and when the signal is
// aborted. Rejects when there is none, or the user or the browser refuses.
export async function readWithCamera<T>(
  video: HTMLVideoElement,
  read: (text: string) => T | undefined,
  signal: AbortSignal,
): Promise<T> {
  signal.throwIfAborted()
  // The one on the back of a phone, or whichever there is.
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 } },
  })
  const letGo = () => {
    for (const track of stream.getTracks()) track.stop()
    video.srcObject = null
  }
  signal.addEventListener('abort', letGo)
  try {
    signal.throwIfAborted()
    video.srcObject = stream
    await video.play()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No canvas to look at the picture on')
    while (stream.active) {
      const { videoWidth: width, videoHeight: height } = video
      if (width > 0 && height > 0) {
        canvas.width = width
        canvas.height = height
        context.drawImage(video, 0, 0)
        const text = textIn(context.getImageData(0, 0, width, height))
        const found = text === undefined ? undefined : read(text)
        if (found !== undefined) return found
      }
      await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY))
      signal.throwIfAborted()
    }
    throw new Error('The camera stopped')
  } finally {
    signal.removeEventListener('abort', letGo)
    letGo()
  }
}
