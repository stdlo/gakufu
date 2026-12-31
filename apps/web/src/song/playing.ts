// Playing a song from one of its chords to its end, and marking the one that
// sounds on its sheet.

import type { ClickBeat, Sound } from '@gakufu/core'
import {
  areFetched,
  expectSound,
  isSampled,
  OWN_SOUND,
  Player,
} from '@gakufu/playback'
import type { PlayedChord, PlayedSong } from '@gakufu/song/play'
import type { Song } from '@gakufu/song'
import { startFollowing } from '../following.ts'
import { inWords } from '../pointer.ts'
import { SLOW, STOPPED, whyNoSound } from '../soundNotices.ts'
import { waitFor } from '../soundsReady.ts'
import type { ChordShown } from './chordShapes.ts'
import { performedSong } from './performance.ts'
import { chordId, heightAt, inSight } from './useSheet.ts'

// By now a sound has started, or it is said that it is waited for.
const SLOW_MILLISECONDS = 1000

// Starts what a player has, says why where no sound comes or that it is slow
// to, and resolves with whether it came.
export async function sound(
  player: Player,
  countIn: ClickBeat[],
  say: (notice: string | undefined) => void,
): Promise<boolean> {
  let isWaiting = false
  const slow = setTimeout(() => {
    isWaiting = player.isPlaying
    if (isWaiting) say(SLOW)
  }, SLOW_MILLISECONDS)
  try {
    await player.play(0, countIn)
    if (isWaiting) say(undefined)
    return true
  } catch (error) {
    say(inWords(whyNoSound(error)))
    return false
  } finally {
    clearTimeout(slow)
  }
}

export type Timbre = { on: ChordShown['on']; sound: Sound }

export type Playing = {
  // The number of the chord that sounds.
  chordNow: () => number
  // The sound it is heard in, to its end: the app's own where the one asked for
  // was not ready in time.
  heardIn: () => Sound
  setSpeed: (speed: number) => void
  stop: () => void
}

function markOf({ section, place }: PlayedChord): HTMLElement | null {
  return document.getElementById(chordId(section, place))
}

// What a chord stands in that is brought up whole: a riff, or the words under
// it.
function blockOf(mark: HTMLElement): Element {
  return mark.closest('.riff, .unit') ?? mark
}

type Height = { top: number; bottom: number }

// Whether two chords stand on one line, whose heights a browser may round.
function isLevel(line: Height, other: Height | undefined): boolean {
  return other !== undefined && Math.abs(line.top - other.top) < 1
}

// Marks the chord that sounds and keeps its line in sight, until it is stopped.
function startMarking(
  sheet: HTMLElement,
  chords: PlayedChord[],
  chordNow: () => number,
): () => void {
  const lineOf = (chord: PlayedChord | undefined) => {
    const mark = chord && markOf(chord)
    if (!mark) return undefined
    const { top, bottom } = blockOf(mark).getBoundingClientRect()
    return { top: heightAt(sheet, top), bottom: heightAt(sheet, bottom) }
  }
  const follower = startFollowing({
    scroller: sheet,
    screen() {
      const { top, height } = inSight(sheet)
      const from = heightAt(sheet, top)
      return { top: from, bottom: from + height }
    },
    lineWith(number) {
      const line = lineOf(chords[number])
      if (!line) return undefined
      let first = number
      while (first > 0 && isLevel(line, lineOf(chords[first - 1]))) first -= 1
      return { ...line, first }
    },
    showFrom(top) {
      sheet.scrollTop += top - heightAt(sheet, inSight(sheet).top)
    },
  })
  let marked: HTMLElement | null = null
  let frame = requestAnimationFrame(function follow() {
    frame = requestAnimationFrame(follow)
    const now = chordNow()
    const chord = chords[now]
    const mark = chord ? markOf(chord) : null
    if (mark !== marked) {
      marked?.removeAttribute('data-sounds')
      mark?.setAttribute('data-sounds', '')
      marked = mark
    }
    follower.follow(now)
    if (mark) follower.followZoomed(mark)
  })
  return () => {
    cancelAnimationFrame(frame)
    marked?.removeAttribute('data-sounds')
    follower.stop()
  }
}

export function startPlaying(on: {
  sheet: HTMLElement
  song: Song
  played: PlayedSong
  // The chord to start from, and the beats before it.
  from: number
  countIn: ClickBeat[]
  speed: number
  timbre: Timbre
  say: (notice: string | undefined) => void
  // Called as it starts to wait for its sound, and once it no longer does.
  onWaiting: (isWaiting: boolean) => void
  // Called once it is over by itself, with the chord to go on from.
  onOver: (next: number) => void
}): Playing {
  const { from, played, timbre } = on
  const { chords } = played
  const start = chords[from]?.start ?? 0
  const player = new Player(() => on.say(STOPPED))
  let heardIn = timbre.sound
  player.load(performedSong(on.song, played, from, timbre))
  player.setTempoScale(on.speed)
  const chordNow = () => {
    const position = start + player.position
    const next = chords.findIndex((chord) => chord.start > position)
    return Math.max(from, (next === -1 ? chords.length : next) - 1)
  }
  const stopMarking = startMarking(on.sheet, chords, chordNow)
  let isOver = false
  function end() {
    isOver = true
    stopMarking()
  }
  player.onPlayingChange(() => {
    // A player that has to take another output stops, and starts at once.
    queueMicrotask(() => {
      if (isOver || player.isPlaying) return
      end()
      // It rests where the sound died, and at its start once it was played.
      on.onOver(player.position > 0 ? chordNow() : 0)
    })
  })
  const over = new AbortController()
  async function begin(): Promise<void> {
    if (!areFetched([heardIn])) {
      // The press that asked for it is over by the time it is.
      expectSound()
      on.onWaiting(true)
      const wanted = {
        sounds: [heardIn],
        notes: player.heard.performance.notes,
      }
      const notice = await waitFor(wanted, on.say, over.signal)
      if (over.signal.aborted) return
      on.onWaiting(false)
      on.say(notice)
      if (!areFetched([heardIn]) && isSampled(heardIn)) {
        heardIn = OWN_SOUND[heardIn]
      }
    }
    // With no sound the next press starts where this one did.
    if (!(await sound(player, on.countIn, on.say))) on.onOver(from)
  }
  void begin()
  return {
    chordNow,
    heardIn: () => heardIn,
    setSpeed: (speed) => player.setTempoScale(speed),
    stop() {
      over.abort()
      end()
      player.stop()
    },
  }
}
