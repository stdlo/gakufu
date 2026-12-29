// What the panels leave to Help: each an entry that a panel's “?” opens
// Help at, in a few plain lines.

export const TOPIC_NAMES = [
  'keeping',
  'files',
  'sounds',
  'importedSounds',
  'keys',
  'tab',
  'pdf',
  'playIn',
  'line',
  'words',
  'checking',
] as const

export type Topic = (typeof TOPIC_NAMES)[number]

export const TOPICS: Record<Topic, { title: string; lines: string[] }> = {
  keeping: {
    title: 'Keeping scores',
    lines: [
      'Scores are kept in this browser alone, and a browser may delete them.',
      'Safari does after seven days of use without Gakufu, unless Gakufu is on the Home Screen.',
      '“Save a copy”, in a score’s menu, makes a file to keep.',
      'A deleted score can be put back for two days.',
    ],
  },
  files: {
    title: 'Files that open',
    lines: [
      'A Gakufu file, MusicXML from another program, a MuseScore file, or a MIDI file.',
      'The .mxl and .omr files the script makes from a PDF, both at once.',
      'A score from musescore.com: download it there, then “Open a file”.',
    ],
  },
  sounds: {
    title: 'Sounds',
    lines: [
      'A sound with a size is recordings of the instrument.',
      'They are fetched when it is first heard or chosen, then kept on this device.',
      '“Made here” needs nothing fetched.',
      'Export MIDI names the part’s instrument, not its sound.',
    ],
  },
  importedSounds: {
    title: 'Importing a sound',
    lines: [
      'A soundfont is a file of recorded instruments. Gakufu reads .sf2 and its smaller form, .sf3, and no .sfz.',
      'Many are free. One that comes as a .zip or a .7z has to be unpacked first.',
      'It is read in this browser and sent nowhere. Once you choose a sound, the file is kept for use with no network.',
      'The score has the sound’s name, not the sound. Without the same file here, the app’s own sound plays.',
      'Heard as the file says: its keys, strengths, tuning, loops, and how a note starts, fades, and ends.',
      'Each sound is brought to about the loudness of the app’s own.',
      'Left out: filters, vibrato, tremolo, stereo, reverb, and chorus.',
      'Also left out: what the wheels and pedals of a keyboard, or a harder strike, change besides the recording.',
      'And: the end some recordings have for after a key is let go, and a drum that cuts off another.',
      'And: a key or a strength that a file forces on every note, and the extra detail of 24-bit recordings.',
      'A note outside the sound’s keys is silent, and one with no loop rings for 8 seconds at most.',
      'All that is played at a time can take 200 MB of memory. A sound that needs more is refused.',
    ],
  },
  keys: {
    title: 'Keys being tried',
    lines: [
      '“J K through a chord”: J and K go through a chord’s notes one at a time before the next staff.',
      'Off, they go straight to the staff. Either way, ; and , pick one note of a chord.',
      '“Arrows as H J K L”: ↑ and ↓ go from staff to staff, and with Shift change the pitch.',
      'Off, ↑ and ↓ change the pitch, as in other notation programs.',
    ],
  },
  tab: {
    title: 'Pasting a tab',
    lines: [
      'A tab is a line of dashes for each string, with the frets on them.',
      'A chord sheet has its chord names on a line over the words, or in brackets among them.',
      'A text may have both.',
      'Neither says how long anything lasts: the rhythm and a chord sheet’s measures are a guess to put right.',
      'A chord written twice is played for two measures.',
      '“Send to Gakufu” is a small script for the pages of Ultimate Guitar.',
      'It runs only on the tab’s page you use it on, and reads what that page shows.',
      'It sends nothing anywhere but to Gakufu in your own browser.',
    ],
  },
  pdf: {
    title: 'Reading a PDF',
    lines: [
      'A PDF, or photos of its pages, is read here in the browser. Nothing is sent anywhere.',
      'The first time, about 200 MB is fetched, then kept for use with no network.',
      'A page takes about a minute and about 2 GB of memory.',
      'Lyrics and chord names come from a PDF that holds them as words, not from a scan or a photo.',
      'The script reads a scan’s words too. It runs Audiveris on your own computer, and sends the PDF nowhere.',
      'The first time, the script downloads Audiveris: 100 to 165 MB.',
      'An import service is for whoever runs their own.',
    ],
  },
  playIn: {
    title: 'Playing in',
    lines: [
      'A MIDI instrument needs Web MIDI: Chrome, Edge, or Firefox on a computer. Safari has none.',
      'In time, a measure you play notes in is replaced whole, in this voice. One you rest through is kept.',
      'In steps, each note or chord goes in at the cursor, with the length the editing bar shows.',
      'The sustain pedal is ignored.',
      'One line of notes: one note at a time, in the range of the part’s instrument.',
      'The same note again is heard when tongued or plucked afresh. Tongued very softly, it may be one long note.',
      'Chords: for chords and two hands, on a piano or a guitar. Play to the click, then press Stop.',
      'Writing it down takes a few seconds for each minute played, and is one step for Undo.',
      'It makes mistakes. In a simple piece about one note in ten is missing, and one in thirteen was never played.',
      'A fast passage loses more than a third of its notes. Slow, steady playing to the click reads best.',
      'A measure with a note it was unsure of is listed to check until you change it or pass it as right.',
      'Wear headphones for the click, or turn it off after the count: the microphone hears it as notes.',
      'The first time, about 1 MB is fetched for chords, then kept for use with no network.',
      'Nothing recorded leaves this page, and the recording is dropped once its notes are written.',
      'The first take measures how late the microphone hears the speakers, with four clicks.',
      'Headphones need a measurement of their own, when put on and when taken off.',
    ],
  },
  line: {
    title: 'The typed line',
    lines: [
      'A key, a time, a clef, a tempo, a title, a composer, or a finger, each with its value: “key G”.',
      'A mark: a dynamic, “rit”, “accel”, “a tempo”, an octave line as “8va”, or a jump as “dc al fine”.',
      '“tab” shows or hides a guitar’s tablature.',
      'Fingers for a chord: one for each note from the lowest, with spaces between.',
    ],
  },
  words: {
    title: 'Words as text',
    lines: [
      'A word goes on a note. A hyphen ends a syllable, and the next goes on the next note: “A-ma-zing”.',
      '_ holds a syllable for one more note. * passes a note with nothing sung.',
      '~ joins words sung on one note: “sweet~the”. A backslash before a mark writes the mark.',
      'A blank line starts the next verse. A line break is a space.',
      'A note tied from the one before takes no word and needs no mark.',
      '“Split words” goes by English spelling. Some words come out wrong: put them right in the text.',
      '“Hold along slurs” puts _ at each note a slur joins to the one before.',
      'With several notes selected, the text is of those notes alone.',
    ],
  },
  checking: {
    title: 'Checking a score',
    lines: [
      '“To check” lists what may be wrong in the score, in the order of the music. Its button says how many are left.',
      'A press on a line goes to its measure, and to its place on the original page. Its buttons are ways to put it right.',
      'Or change the notes yourself: it leaves the list once it is right.',
      'Each has a tag over its measure. “short” and “long”: the notes don’t add up to the time signature.',
      '“unsure”: an import or a take may have misread the notes, and the measure is tinted.',
      '“guess”: an import added the measure so that the line comes out even. It holds the chord before it.',
      '“low”, “high”, and “range”: notes the instrument can’t play.',
      '“jump”: a D.C., D.S., or coda that can’t be followed. The score is played straight through.',
      'F8 goes to the next, Shift+F8 to the one before, and ! shows or hides the list.',
      'While editing, Enter passes the one you are at as right and goes to the next. Undo takes that back.',
      'One you passed is asked again only if its measure changes.',
      'What an import left out or changed for good is in the bar over the score, and stays under the list.',
    ],
  },
}
