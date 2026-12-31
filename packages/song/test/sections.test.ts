import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sectionsPlayed, type Line } from '../src/index.ts'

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
  const played = sectionsPlayed({ sections })
  assert.equal(played[1], second)
  assert.equal(played[2], chorus)
  assert.equal(played[3], second)
  assert.equal(played[4], sections[4])
})

test('many sections with long names are told apart at once', () => {
  const lines: Line[] = [{ kind: 'words', text: 'la', chords: [] }]
  const sections = Array.from({ length: 1000 }, (_, index) => ({
    name: `${'1.'.repeat(95)}a${String.fromCodePoint(0x4e00 + index)}`,
    lines: index < 500 ? lines : [],
  }))
  const from = performance.now()
  assert.deepEqual(sectionsPlayed({ sections }), sections)
  // Each took a look at every one before it, for half a minute in all.
  assert.ok(performance.now() - from < 5000)
})
