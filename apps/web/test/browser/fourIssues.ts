// A MusicXML file with four issues, for a walk from four to none:
// its second measure a beat short, its fourth a beat long, a note in its
// fifth under a soprano recorder's range, and in its sixth a D.S. with no
// segno to go back to.

const MEASURES = [
  ['C5', 'D5', 'E5', 'F5'],
  ['C5', 'D5', 'E5'],
  ['E5', 'D5', 'C5', 'D5'],
  ['D5', 'E5', 'F5', 'G5', 'A5'],
  ['G3', 'E5', 'D5', 'C5'],
  ['C5', 'D5', 'E5', 'C5'],
]

const FIRST =
  '<attributes><divisions>1</divisions><key><fifths>0</fifths></key>' +
  '<time><beats>4</beats><beat-type>4</beat-type></time>' +
  '<clef><sign>G</sign><line>2</line></clef></attributes>'

const JUMP =
  '<direction placement="above"><direction-type><words>D.S. al Fine</words>' +
  '</direction-type><sound dalsegno="segno"/></direction>'

function note(pitch: string): string {
  const [step, octave] = pitch
  return (
    `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch>` +
    '<duration>1</duration><type>quarter</type></note>'
  )
}

const measures = MEASURES.map(
  (pitches, index) =>
    `<measure number="${index + 1}">${index === 0 ? FIRST : ''}` +
    `${pitches.map(note).join('')}${index === 5 ? JUMP : ''}</measure>`,
)

export const FOUR_ISSUES = {
  name: 'Four issues.musicxml',
  mimeType: 'application/xml',
  buffer: Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">' +
      '<work><work-title>Four issues</work-title></work><part-list>' +
      '<score-part id="P1"><part-name>Recorder</part-name></score-part>' +
      `</part-list><part id="P1">${measures.join('')}</part></score-partwise>`,
  ),
}

// The lines of the list for it, in the order of the music.
export const FOUR_LINES = [
  'Measure 2: 3 beats, not 4.',
  'Measure 4: 5 beats, not 4.',
  'Measure 5: 1 note too low for the recorder.',
  'Measure 6: the D.S. has no segno before it.',
]
