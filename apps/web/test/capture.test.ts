import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

type Processor = {
  port: { onmessage: ((event: unknown) => void) | null; postMessage: unknown }
  process: (inputs: Float32Array[][]) => boolean
}

test("the microphone's processor runs until the page ends it, then lets the browser free it", async () => {
  // What the audio thread gives a worklet.
  const postMessage = mock.fn()
  const registered: (new () => Processor)[] = []
  Object.assign(globalThis, {
    currentTime: 1.5,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage }
    },
    registerProcessor: (_name: string, made: new () => Processor) =>
      registered.push(made),
  })
  await import(new URL('../src/capture.worklet.js', import.meta.url).href)
  const [Capture] = registered
  assert.ok(Capture)
  const capture = new Capture()
  const samples = Float32Array.of(0.1, 0.2)

  assert.equal(capture.process([[samples]]), true)
  assert.equal(capture.process([[]]), true)
  assert.deepEqual(postMessage.mock.calls[0]?.arguments, [
    { samples, time: 1.5 },
  ])
  capture.port.onmessage?.({ data: 'end' })
  assert.equal(capture.process([[samples]]), false)
  assert.equal(postMessage.mock.callCount(), 1)
})
