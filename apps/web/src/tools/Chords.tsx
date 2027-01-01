// A chord by its name, and how a guitar in standard tuning and a piano play
// it, with no score open: the look-up that the fingering window has.

import {
  midiNumber,
  STANDARD_GUITAR_TUNING,
  type Instrument,
  type Note,
} from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useState } from 'react'
import { ChordLookUp } from '../chords/ChordLookUp.tsx'
import { playChord } from '../song/sounding.ts'

const GUITAR: Guitar = { tuning: STANDARD_GUITAR_TUNING, capo: 0 }
// The look-up asks which recorder a note is fingered on. Here it shows none.
const RECORDER: Recorder = { size: 'soprano', system: 'baroque' }
const INSTRUMENTS: Instrument[] = ['guitar', 'piano']

export function Chords() {
  // Why a chord that was pressed made no sound.
  const [notice, setNotice] = useState<string>()

  function play(notes: Note[], on: Instrument) {
    // A recorder, which is not shown here, plays no chord.
    if (on === 'recorder') return
    void playChord({ midis: notes.map(midiNumber), on }, on, setNotice)
  }

  return (
    <main className="chords-tool" data-help="tools">
      <ChordLookUp
        shown={undefined}
        guitar={GUITAR}
        recorder={RECORDER}
        instruments={INSTRUMENTS}
        onPlay={play}
      />
      <p className="detail" role="status">
        {notice}
      </p>
    </main>
  )
}
