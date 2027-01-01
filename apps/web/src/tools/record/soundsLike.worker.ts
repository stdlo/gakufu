// Runs off the page's thread, so that the page goes on: tells what a recording
// sounds like.

import { soundsLike } from '@gakufu/tools'
import type { Sound } from './hearing.ts'

addEventListener('message', ({ data }: MessageEvent<Sound>) => {
  postMessage(soundsLike(data.samples, data.rate))
})
