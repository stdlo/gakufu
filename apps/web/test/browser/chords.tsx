// The page the browser test drives: the look-up of chords with no editor around
// it, showing the selection picked, and keeping what it plays and inserts.

import {
  STANDARD_GUITAR_TUNING,
  type Instrument,
  type Note,
  type Pitch,
} from '@gakufu/core'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChordLookUp } from '../../src/chords/ChordLookUp.tsx'
import type { Shown } from '../../src/chords/shown.ts'
// Puts the look and its colours on the page, as the app does.
import '../../src/settings.ts'
import '../../src/styles.css'

type Sent = { notes: Note[]; instrument: Instrument }

const page: { played: Sent[]; inserted: Sent[] } = { played: [], inserted: [] }

declare global {
  interface Window {
    lookUp: typeof page
  }
}

window.lookUp = page

function naturals(...steps: Pitch['step'][]): Pitch[] {
  return steps.map((step) => ({ step, alter: 0, octave: 4 }))
}

const ALL: Instrument[] = ['guitar', 'piano', 'recorder']

const SELECTIONS = new Map<string, Shown | undefined>([
  ['Nothing', undefined],
  ['F#m7', { symbol: 'F#m7' }],
  ['A4', { events: [{ notes: naturals('A') }] }],
  ['C E G', { events: [{ notes: naturals('C', 'E', 'G') }] }],
  ['C E G A', { events: [{ notes: naturals('C', 'E', 'G', 'A') }] }],
  [
    'G# B# D#',
    {
      events: [
        {
          notes: [
            { step: 'G', alter: 1, octave: 4 },
            { step: 'B', alter: 1, octave: 4 },
            { step: 'D', alter: 1, octave: 5 },
          ],
        },
      ],
    },
  ],
  ['C D E F', { events: [{ notes: naturals('C', 'D', 'E', 'F') }] }],
])

function Page() {
  const [selection, setSelection] = useState('Nothing')
  return (
    <>
      <label>
        Selection{' '}
        <select
          value={selection}
          onChange={(event) => setSelection(event.target.value)}
        >
          {[...SELECTIONS.keys()].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <ChordLookUp
        shown={SELECTIONS.get(selection)}
        guitar={{ tuning: STANDARD_GUITAR_TUNING, capo: 0 }}
        recorder={{ size: 'soprano', system: 'baroque' }}
        instruments={ALL}
        onPlay={(notes, instrument) => page.played.push({ notes, instrument })}
        onInsert={(notes, instrument) =>
          page.inserted.push({ notes, instrument })
        }
      />
    </>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
createRoot(root).render(<Page />)
