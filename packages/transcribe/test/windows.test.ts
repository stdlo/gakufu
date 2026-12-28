import assert from 'node:assert/strict'
import { test } from 'node:test'
import { likelihoodsOf, SAMPLE_RATE } from '../src/index.ts'

const KEYS = 88
const WINDOW_FRAMES = 172

// Stands in for the model: every frame of the window it is given says
// which window it was and which of its frames, and the windows are kept.
function countingModel() {
  const windows: Float32Array[] = []
  const hear = (window: Float32Array) => {
    const sounding = new Float32Array(WINDOW_FRAMES * KEYS)
    for (let frame = 0; frame < WINDOW_FRAMES; frame += 1) {
      sounding.fill(
        windows.length * 1000 + frame,
        frame * KEYS,
        (frame + 1) * KEYS,
      )
    }
    windows.push(window)
    return Promise.resolve({ sounding, starting: sounding.slice() })
  }
  return { windows, hear }
}

test('a recording goes through the model in windows that overlap, each giving up the fifteen frames at its ends', async () => {
  // Three seconds, whose samples count up from one.
  const audio = Float32Array.from(
    { length: 3 * SAMPLE_RATE },
    (_, index) => index + 1,
  )
  const { windows, hear } = countingModel()
  const progress: number[] = []
  const { sounding } = await likelihoodsOf(audio, hear, (share) =>
    progress.push(share),
  )

  // Just under two seconds each: the first starts 3,840 samples before
  // the recording, in silence, and the second 36,164 samples after it.
  assert.deepEqual(
    windows.map((window) => window.length),
    [43844, 43844],
  )
  assert.deepEqual([...(windows[0]?.subarray(3838, 3842) ?? [])], [0, 0, 1, 2])
  assert.equal(windows[1]?.[0], 32325)
  // The recording ends before the second window does.
  assert.deepEqual([...(windows[1]?.subarray(33825, 33827) ?? [])], [66150, 0])

  // 86 frames a second: frames 15 to 156 of the first window, then of the
  // second from its frame 15 on.
  const firstOfEachFrame = Array.from(
    { length: sounding.length / KEYS },
    (_, frame) => sounding[frame * KEYS],
  )
  assert.equal(firstOfEachFrame.length, 258)
  assert.deepEqual(firstOfEachFrame.slice(0, 2), [15, 16])
  assert.deepEqual(firstOfEachFrame.slice(141, 144), [156, 1015, 1016])
  assert.equal(firstOfEachFrame.at(-1), 1130)
  assert.deepEqual(progress, [0, 0.5, 1])
})

test('a recording too short for one frame goes through no window', async () => {
  const { windows, hear } = countingModel()
  const { sounding } = await likelihoodsOf(
    new Float32Array(200),
    hear,
    () => {},
  )
  assert.equal(sounding.length, 0)
  assert.equal(windows.length, 0)
})
