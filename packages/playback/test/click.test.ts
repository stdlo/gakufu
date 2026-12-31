import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Click, type Tick } from '../src/click.ts'
import { turnOn } from '../src/output.ts'
import {
  clicksFrom,
  clockGoesOn,
  clockTime,
  pageIsHeldUpFor,
  standInForAudio,
} from './audioClock.ts'

standInForAudio()

// Clicks every so many seconds, four to a measure.
function every(seconds: number): (from: number, to: number) => Tick[] {
  return (from, to) => {
    const ticks: Tick[] = []
    for (let beat = Math.max(0, Math.floor(from / seconds)); ; beat += 1) {
      const time = beat * seconds
      if (time >= to) return ticks
      if (time >= from) ticks.push({ time, isDownbeat: beat % 4 === 0 })
    }
  }
}

let over = new AbortController()
afterEach(async () => {
  over.abort()
  over = new AbortController()
  // What was given before is over by then.
  await clockGoesOn(2)
})

async function outputThatIsOn() {
  const on = turnOn()
  await clockGoesOn(0.1)
  return on
}

// The times of the clicks from the first on, to a thousandth.
function timesFrom(start: number, downbeat: number): number[] {
  return clicksFrom(start).map(({ start: time }) =>
    Number((time - downbeat).toFixed(3)),
  )
}

test('clicks keep their time for ten minutes on a page whose timers come once a second', async () => {
  const output = await outputThatIsOn()
  const began = clockTime()
  const click = new Click()
  const downbeat = click.start(output, every(0.4), 0, over.signal)
  for (let second = 0; second < 600; second += 1) await pageIsHeldUpFor(1)
  const clicks = clicksFrom(began)
  assert.equal(clicks.length, 1500)
  const astray = clicks.map(({ start }, beat) =>
    Math.abs(start - downbeat - beat * 0.4),
  )
  assert.ok(Math.max(...astray) < 0.000_001)
  assert.ok(clicks.every(({ isDownbeat }, beat) => isDownbeat === !(beat % 4)))
})

test('another tempo is heard at once, with nothing left of the last', async () => {
  const output = await outputThatIsOn()
  const began = clockTime()
  const click = new Click()
  const downbeat = click.start(output, every(0.5), 0, over.signal)
  await clockGoesOn(1.3)
  click.change(() => every(0.2), 'click')
  await clockGoesOn(0.9)
  assert.deepEqual(
    timesFrom(began, downbeat),
    [0, 0.5, 1, 1.2, 1.4, 1.6, 1.8, 2],
  )
})

test('a click that is due at the very time of a change is heard once', async () => {
  const output = await outputThatIsOn()
  const began = clockTime()
  const click = new Click()
  const downbeat = click.start(output, every(0.5), 0, over.signal)
  await clockGoesOn(1.3)
  click.change((now) => {
    const isDue = (from: number, to: number) => now >= from && now < to
    return (from, to) =>
      isDue(from, to) ? [{ time: now, isDownbeat: false }] : []
  }, 'click')
  await clockGoesOn(0.9)
  assert.deepEqual(timesFrom(began, downbeat), [0, 0.5, 1, 1.2])
})

test('what a page that was held up has missed is not heard all at once', async () => {
  const output = await outputThatIsOn()
  const began = clockTime()
  const downbeat = new Click().start(output, every(0.5), 0, over.signal)
  await pageIsHeldUpFor(5.3)
  await clockGoesOn(1)
  assert.deepEqual(timesFrom(began, downbeat), [0, 0.5, 1, 5.5, 6])
})

test('no more clicks are given once it is stopped', async () => {
  const output = await outputThatIsOn()
  const click = new Click()
  click.start(output, every(0.5), 0, over.signal)
  await clockGoesOn(1)
  over.abort()
  assert.equal(click.time, undefined)
  click.change(() => every(0.1), 'wood')
  // Those given before go silent with what they are mixed into.
  const given = clockTime() + 1.5
  await clockGoesOn(3)
  assert.deepEqual(clicksFrom(given), [])
})
