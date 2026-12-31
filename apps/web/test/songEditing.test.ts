import {
  newSong,
  renameChord,
  songText,
  transposeSong,
  withFields,
  withText,
} from '@gakufu/song'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canUndo,
  changed,
  opened,
  playedOtherwise,
  redone,
  typed,
  undone,
  withTextClosed,
  withTextOpen,
  type SongEditing,
} from '../src/song/editing.ts'
import { readSongLine } from '../src/song/songLine.ts'

const TEXT = 'G     F\nPaper kites'

function kites(): SongEditing {
  return opened(withText(newSong('kites'), TEXT).song)
}

function up(editing: SongEditing): SongEditing {
  return changed(editing, (song) => transposeSong(song, 2).song)
}

test('each change is undone and done again, one after the other', () => {
  const moved = up(kites())
  const renamed = changed(moved, (song) => renameChord(song, 'G', 'Gmaj7'))
  assert.equal(songText(renamed.song), 'A     Gmaj7\nPaper kites')
  assert.equal(songText(undone(renamed).song), 'A     G\nPaper kites')
  assert.equal(songText(undone(undone(renamed)).song), TEXT)
  const again = redone(redone(undone(undone(renamed))))
  assert.equal(songText(again.song), 'A     Gmaj7\nPaper kites')
})

test('a change after an undo leaves nothing to do again', () => {
  const other = up(undone(up(kites())))
  assert.equal(redone(other), other)
})

test('typing after an undo leaves nothing to do again', () => {
  const back = undone(typed(withTextOpen(up(kites())), 'A\nPaper boats'))
  assert.equal(songText(redone(back).song), 'A\nPaper boats')
  assert.deepEqual(typed(back, 'A\nPaper planes').future, [])
})

test('a change that changes nothing is no step', () => {
  const editing = kites()
  assert.equal(
    changed(editing, (song) => transposeSong(song, 0).song),
    editing,
  )
  assert.equal(canUndo(editing), false)
})

test('the song has the text as it is typed, and all that was typed is one step', () => {
  const some = typed(withTextOpen(kites()), 'G\nPaper')
  const more = typed(some, 'G\nPaper boats')
  assert.equal(songText(more.song), 'G\nPaper boats')
  assert.equal(canUndo(more), true)
  const closed = withTextClosed(more)
  assert.equal(closed.text, undefined)
  assert.equal(songText(undone(closed).song), TEXT)
})

test('a text that is closed as it was opened is no step', () => {
  assert.equal(canUndo(withTextClosed(withTextOpen(kites()))), false)
})

test('undo while the text is open takes what was typed back, in the text too', () => {
  const back = undone(typed(withTextOpen(kites()), 'G\nPaper boats'))
  assert.equal(songText(back.song), TEXT)
  assert.equal(back.text?.typed, TEXT)
})

test('a song transposed with its text open has what was typed, and the text has the new names', () => {
  const moved = up(typed(withTextOpen(kites()), 'G\nPaper boats'))
  assert.equal(moved.text?.typed, 'A\nPaper boats')
  assert.equal(songText(undone(moved).song), 'G\nPaper boats')
  assert.equal(songText(undone(undone(moved)).song), TEXT)
})

test('a text that no song can hold leaves the song as it was and says why', () => {
  const long = 'G\n' + 'Paper kites\n'.repeat(20_001)
  const refused = typed(withTextOpen(kites()), long)
  assert.equal(songText(refused.song), TEXT)
  assert.equal(refused.text?.typed, long)
  assert.match(refused.text?.problem ?? '', /song/)
  assert.equal(typed(refused, 'G\nPaper').text?.problem, undefined)
})

test('a sheet that is the first text of a song tells its capo and shapes as a pasted one does, and undo takes them back', () => {
  const sheet = '{capo: 2}\n{define: G frets 3 2 0 0 0 3}\n[Verse]\nG\nla'
  const pasted = withTextClosed(
    typed(withTextOpen(opened(newSong('kites'))), sheet),
  )
  assert.equal(pasted.song.capo, 2)
  assert.deepEqual(pasted.song.shapes, [
    { name: 'G', frets: [3, 2, 0, 0, 0, 3] },
  ])
  assert.equal(songText(pasted.song), '[Verse]\nG\nla')
  assert.deepEqual(undone(pasted).song, newSong('kites'))
})

test('a typed line says what it does to a song, or why it does nothing', () => {
  const song = { ...newSong('hours'), capo: 2, tempo: 96 }
  const said = (line: string) => readSongLine(line, song).says
  assert.equal(said('transpose 1'), 'Transpose up a semitone')
  assert.equal(said('Transpose -3'), 'Transpose down 3 semitones')
  assert.equal(said('transpose 12'), 'Type how many semitones, from -11 to 11.')
  assert.equal(said('capo off'), 'No capo, in the same key')
  assert.equal(said('capo 2'), 'That is how it is already.')
  assert.equal(said('tempo'), 'Type beats a minute, up to 400, or 0 for none.')
  assert.equal(
    said('lines 4'),
    'Type transpose, capo, or tempo, and a number. “lines” is none of these.',
  )
  assert.equal(readSongLine('capo 13', song).change, undefined)
})

test('a tempo that is set is the one a song plays at, in place of its patterns’ own', () => {
  const song = withFields(newSong('hours'), {
    tempo: 60,
    strums: [
      { part: 'Verse', tempo: 120, division: 8, strokes: ['down', 'up'] },
    ],
  })
  for (const [line, tempo] of [
    ['tempo 90', 90],
    ['tempo 60', 60],
    ['tempo 0', undefined],
  ] as const) {
    const set = readSongLine(line, song).change?.(song).song
    assert.equal(set?.tempo, tempo)
    assert.deepEqual(set?.strums, [
      { part: 'Verse', division: 8, strokes: ['down', 'up'] },
    ])
  }
})

test('how long a song takes is no step, and Undo does not take it back', () => {
  const slower = playedOtherwise(kites(), (song) => ({
    ...song,
    duration: 200,
  }))
  assert.equal(canUndo(slower), false)
  const back = undone(up(slower))
  assert.equal(songText(back.song), TEXT)
  assert.equal(back.song.duration, 200)
  const timedLater = playedOtherwise(up(kites()), (song) => ({
    ...song,
    duration: 200,
  }))
  assert.equal(undone(timedLater).song.duration, 200)
})

test('how long a song takes changes while its text is open, and is no step', () => {
  const open = playedOtherwise(withTextOpen(kites()), (song) => ({
    ...song,
    duration: 200,
  }))
  assert.equal(canUndo(open), false)
  const wordsBack = undone(typed(open, 'A\nPaper boats'))
  assert.equal(songText(wordsBack.song), TEXT)
  assert.equal(wordsBack.song.duration, 200)
})
