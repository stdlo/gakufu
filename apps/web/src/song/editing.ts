// A song while it is changed: what it is now, what Undo and Redo go to, and its
// text while that is open. Every change is a new one of these.

import {
  songText,
  SongError,
  withText,
  type Song,
  type Told,
} from '@gakufu/song'

// The text of a song as it is typed in. The song has it as soon as it can be
// read, and is one step for Undo once the text is closed or something else is
// changed.
type OpenText = {
  typed: string
  // The song before anything was typed.
  before: Song
  // Why the song is still as it was before the last letters.
  problem?: string
  // What of the text the song has in another way than it is typed.
  told: Told[]
}

export type SongEditing = {
  song: Song
  past: Song[]
  future: Song[]
  text?: OpenText
}

export function opened(song: Song): SongEditing {
  return { song, past: [], future: [] }
}

function openText(song: Song): OpenText {
  return { typed: songText(song), before: song, told: [] }
}

// The same with what was typed so far made a step.
function withTextKept({ song, past, future, text }: SongEditing): SongEditing {
  return text && text.before !== song
    ? { song, past: [...past, text.before], future: [] }
    : { song, past, future }
}

// The same after another change, with the text anew if it was open.
function withTextAnew(
  { text }: SongEditing,
  changed: SongEditing,
): SongEditing {
  return text ? { ...changed, text: openText(changed.song) } : changed
}

export function changed(
  editing: SongEditing,
  change: (song: Song) => Song,
): SongEditing {
  const kept = withTextKept(editing)
  const song = change(kept.song)
  if (song === kept.song) return editing
  return withTextAnew(editing, {
    song,
    past: [...kept.past, kept.song],
    future: [],
  })
}

// The song with how it is played changed, and none of its words or chords. Undo
// does not step through that, and does not take it back.
export function playedOtherwise(
  editing: SongEditing,
  change: (song: Song) => Song,
): SongEditing {
  const { past, future, text } = editing
  const song = change(editing.song)
  const before = text?.before === editing.song ? song : undefined
  return {
    song,
    past: past.map(change),
    future: future.map(change),
    ...(text && { text: { ...text, before: before ?? change(text.before) } }),
  }
}

export function undone(editing: SongEditing): SongEditing {
  const { song, past, future } = withTextKept(editing)
  const before = past.at(-1)
  if (!before) return editing
  return withTextAnew(editing, {
    song: before,
    past: past.slice(0, -1),
    future: [song, ...future],
  })
}

export function redone(editing: SongEditing): SongEditing {
  const { song, past, future } = withTextKept(editing)
  const [next, ...others] = future
  if (!next) return editing
  return withTextAnew(editing, {
    song: next,
    past: [...past, song],
    future: others,
  })
}

export function canUndo({ song, past, text }: SongEditing): boolean {
  return past.length > 0 || (text !== undefined && text.before !== song)
}

export function withTextOpen(editing: SongEditing): SongEditing {
  return editing.text ? editing : { ...editing, text: openText(editing.song) }
}

// The open text with a new line at a place of it, to be typed in. An empty line is
// none of the song's until something is.
export function withLineBroken(editing: SongEditing, at: number): SongEditing {
  const { text } = editing
  if (!text) return editing
  const broken = `${text.typed.slice(0, at)}\n${text.typed.slice(at)}`
  return { ...editing, text: { ...text, typed: broken } }
}

export function withTextClosed(editing: SongEditing): SongEditing {
  return withTextKept(editing)
}

// The same with other words in the open text. A text that can't be read as a
// song leaves the song as it was and says why.
export function typed(editing: SongEditing, text: string): SongEditing {
  if (!editing.text) return editing
  const { before } = editing.text
  try {
    const { song, told } = withText(before, text)
    const read = { typed: text, before, told }
    return { ...editing, song, future: [], text: read }
  } catch (error) {
    if (!(error instanceof SongError)) throw error
    const problem = error.message
    return { ...editing, text: { ...editing.text, typed: text, problem } }
  }
}
