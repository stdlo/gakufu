// What an open song does by itself: it scrolls, or it is played and followed.
// Only one of the two goes at a time, and neither while its words are edited.

import type { ClickBeat } from '@gakufu/core'
import { Player } from '@gakufu/playback'
import { SongError, type Song } from '@gakufu/song'
import {
  countIn,
  playSong,
  secondsToPlay,
  type PlayedChord,
  type PlayedSong,
} from '@gakufu/song/play'
import { sound, startPlaying, type Playing, type Timbre } from './playing.ts'
import { leftToScroll, startScrolling } from './scrolling.ts'
import { hush } from './sounding.ts'
import { chordId, inSight, openRepeats } from './useSheet.ts'

export type Going = {
  does: 'nothing' | 'scrolling' | 'playing'
  // Whether what is to be played waits for its sound.
  isWaiting: boolean
  // How fast it is played, against its own tempo, and whether a measure is
  // counted in. Both are as they were each time a song is opened.
  speed: number
  countsIn: boolean
}

// The song as it is on the sheet, and what its chords sound in.
export type Shown = { song: Song; timbre: Timbre; isTextOpen: boolean }

export type Goer = {
  now: () => Going
  onChange: (listener: () => void) => () => void
  // Tells of the song as it now is on the sheet. What plays goes on with that
  // from the chord that sounds, or stops where that is gone.
  show: (shown: Shown) => void
  toggleScrolling: () => void
  togglePlaying: () => void
  stop: () => void
  setSpeed: (speed: number) => void
  setCountsIn: (countsIn: boolean) => void
}

// The first chord whose line is in sight, or the first of all while the sheet
// is at its start.
function chordInSight({ chords }: PlayedSong, sheet: HTMLElement): number {
  if (sheet.scrollTop <= 0) return 0
  const { top } = inSight(sheet)
  const found = chords.findIndex(({ section, place }) => {
    const button = document.getElementById(chordId(section, place))
    // A browser may round where a line that was turned to stands.
    return button !== null && button.getBoundingClientRect().top >= top - 1
  })
  return Math.max(0, found)
}

// Whether two chords are one place of the sheet.
function isAt(one: PlayedChord | undefined, other: PlayedChord | undefined) {
  return (
    one !== undefined &&
    other !== undefined &&
    chordId(one.section, one.place) === chordId(other.section, other.place)
  )
}

// When everything of a song is played, or a word on why it can't be.
function toPlay(song: Song): PlayedSong | string {
  try {
    const played = playSong(song)
    return played.chords.length > 0 ? played : 'There are no chords to play.'
  } catch (error) {
    if (error instanceof SongError) return error.message
    throw error
  }
}

export function createGoer(
  first: Shown,
  sheetNow: () => HTMLElement | null,
  say: (notice: string | undefined) => void,
): Goer {
  let shown = first
  let going: Going = {
    does: 'nothing',
    isWaiting: false,
    speed: 1,
    countsIn: false,
  }
  const listeners = new Set<() => void>()
  let stopScrolling: (() => void) | undefined
  // How long the song takes, while it scrolls.
  let seconds = 0
  let playing: { now: Playing; played: PlayedSong } | undefined
  // The chord it stopped at, and where the page stood then.
  let rest: { chord: number; top: number } | undefined

  function set(changed: Partial<Going>): void {
    going = { ...going, ...changed }
    for (const listener of listeners) listener()
  }

  // The sheet, once nothing goes and nothing keeps it from going.
  function readySheet(): HTMLElement | undefined {
    stop()
    hush()
    say(undefined)
    const sheet = sheetNow()
    if (!sheet) return undefined
    if (shown.isTextOpen) {
      say('Close the text first.')
      return undefined
    }
    openRepeats(sheet)
    return sheet
  }

  // The beats that a section is counted in by, if that is asked for.
  const beatsBefore = (section: number) =>
    going.countsIn ? countIn(shown.song, section) : []

  function restAt(chord: number): void {
    rest = { chord, top: sheetNow()?.scrollTop ?? 0 }
  }

  function stop(): void {
    stopScrolling?.()
    stopScrolling = undefined
    if (playing) restAt(playing.now.chordNow())
    playing?.now.stop()
    playing = undefined
    if (going.does !== 'nothing') set({ does: 'nothing', isWaiting: false })
  }

  function playFrom(
    from: number,
    played: PlayedSong,
    sheet: HTMLElement,
    beats: ClickBeat[],
    timbre = shown.timbre,
  ): void {
    const { song } = shown
    const now = startPlaying({
      sheet,
      song,
      played,
      from,
      countIn: beats,
      speed: going.speed,
      timbre,
      say,
      onWaiting: (isWaiting) => set({ isWaiting }),
      onOver(next) {
        playing = undefined
        restAt(next)
        set({ does: 'nothing' })
      },
    })
    playing = { now, played }
  }

  return {
    now: () => going,
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    show(next) {
      const { song, timbre } = shown
      const isSame =
        next.song === song &&
        next.timbre.on === timbre.on &&
        next.timbre.sound === timbre.sound
      shown = next
      if (next.isTextOpen) stop()
      if (isSame) return
      if (stopScrolling) seconds = secondsToPlay(next.song)
      const sheet = sheetNow()
      if (!playing || !sheet) return
      const from = playing.now.chordNow()
      const before = playing.played.chords[from]
      const played = toPlay(next.song)
      if (typeof played === 'string' || !isAt(before, played.chords[from])) {
        stop()
        return
      }
      playing.now.stop()
      // It goes on in the sound it was heard in, unless another was chosen.
      const isSameSound = next.timbre.sound === timbre.sound
      const sound = isSameSound ? playing.now.heardIn() : next.timbre.sound
      playFrom(from, played, sheet, [], { ...next.timbre, sound })
    },

    toggleScrolling() {
      if (going.does === 'scrolling') {
        stop()
        return
      }
      const sheet = readySheet()
      if (!sheet) return
      // From its end it starts again.
      if (leftToScroll(sheet) <= 1) sheet.scrollTop = 0
      if (leftToScroll(sheet) <= 1) {
        say('All of it is in sight.')
        return
      }
      seconds = secondsToPlay(shown.song)
      const counting = new Player()
      const beats = beatsBefore(0)
      if (beats.length > 0) void sound(counting, beats, say)
      const stopMoving = startScrolling(sheet, {
        seconds: () => seconds,
        isWaiting: () => counting.isPlaying,
        onEnd: stop,
      })
      stopScrolling = () => {
        stopMoving()
        counting.stop()
      }
      set({ does: 'scrolling' })
    },

    togglePlaying() {
      if (going.does === 'playing') {
        stop()
        return
      }
      const sheet = readySheet()
      if (!sheet) return
      const played = toPlay(shown.song)
      if (typeof played === 'string') {
        say(played)
        return
      }
      const stoppedAt =
        rest?.top === sheet.scrollTop ? played.chords[rest.chord] : undefined
      const from = rest && stoppedAt ? rest.chord : chordInSight(played, sheet)
      const section = played.chords[from]?.section ?? 0
      playFrom(from, played, sheet, beatsBefore(section))
      set({ does: 'playing' })
    },

    stop,
    setSpeed(speed) {
      playing?.now.setSpeed(speed)
      set({ speed })
    },
    setCountsIn: (countsIn) => set({ countsIn }),
  }
}
