import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sectionPlayed, type Line } from '../src/index.ts'
import { paperKites } from './songs.ts'

test('a section that is only named plays the last one written with its name, or else with one that means it', () => {
  const lines: Line[] = [{ kind: 'words', text: 'la', chords: [] }]
  const chorus = { name: 'Chorus', lines }
  const second = { name: 'Chorus 2', lines }
  const sections = [
    chorus,
    second,
    { name: 'Chorus', lines: [] },
    { name: 'chorus 3', lines: [] },
    { name: 'Bridge', lines: [] },
  ]
  const song = { ...paperKites(), sections }
  assert.equal(sectionPlayed(song, 1), second)
  assert.equal(sectionPlayed(song, 2), chorus)
  assert.equal(sectionPlayed(song, 3), second)
  assert.equal(sectionPlayed(song, 4), sections[4])
})
