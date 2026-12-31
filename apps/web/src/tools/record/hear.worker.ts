// Runs off the page's thread, so that the page goes on: hears the one line of
// notes in a recording that was whistled, sung, or blown.

import type { PlayedNote, Range } from '@gakufu/core'
import { hearLine } from '@gakufu/tools'

export type ToHear = {
  samples: Float32Array<ArrayBuffer>
  rate: number
  range: Range
}

addEventListener('message', ({ data }: MessageEvent<ToHear>) => {
  const notes: PlayedNote[] = hearLine(data.samples, data.rate, data.range)
  postMessage(notes)
})
