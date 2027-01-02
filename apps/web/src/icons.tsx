// The few line icons the app's bars use, drawn on a 24 by 24 grid in
// the colour of the text around them.

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  left: 'M20 12H4M10 6l-6 6 6 6',
  right: 'M4 12h16M14 6l6 6-6 6',
  up: 'M12 20V4M6 10l6-6 6 6',
  down: 'M12 4v16M6 14l6 6 6-6',
  erase: 'M8 5h13v14H8l-6-7zM11 9l6 6M17 9l-6 6',
  eraser: 'M9 19l-5-5 9-9 7 7-7 7zM9 9l7 7M4 20h16',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  play: 'M8 5v14l11-7z',
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6h12v12H6z',
  // An hourglass.
  loading: 'M6 3h12M6 21h12M8 3c0 5 8 13 8 18M16 3c0 5-8 13-8 18',
  undo: 'M9 4L4 9l5 5M4 9h10a5.5 5.5 0 0 1 0 11h-3',
  redo: 'M15 4l5 5-5 5M20 9H10a5.5 5.5 0 0 0 0 11h3',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  panel: 'M3 5h18v14H3zM15 5v14',
  panelLeft: 'M3 5h18v14H3zM9 5v14',
  panelFoot: 'M3 5h18v14H3zM3 13h18',
  close: 'M6 6l12 12M18 6L6 18',
  sheet: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  piano: 'M3 5h18v14H3zM9 13v6M15 13v6M9 5v8M15 5v8M7.5 13h3M13.5 13h3',
  keyboard:
    'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M9 14h6M18 14h.01',
  // The socket that a MIDI cable goes into.
  midi: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7 12h.01M8.5 8.5h.01M12 7h.01M15.5 8.5h.01M17 12h.01M10 20v-3h4v3',
  repeat:
    'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  metronome: 'M9 3h6l4 18H5zM6.3 15h11.4M12 15l5-9',
  // A needle on its dial.
  tuner: 'M4 17a8 8 0 0 1 16 0M12 17l4-6M4 20h16',
  microphone:
    'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  // Three quarters of a ring, for what goes round while it works.
  turning: 'M12 4a8 8 0 1 1-8 8',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01',
  note: 'M10 18.5a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0zM10 18.5V5l8-2v4l-8 2',
  stand: 'M5 4h14v10H5zM12 14v6M8 20h8',
  grip: 'M5 9h14M5 15h14',
  dots: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  float: 'M3 9V5h18v14h-6M3 13h8v7H3z',
  fit: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  check: 'M5 12l5 5 9-10',
  // Three notes on one stem.
  chord:
    'M14 19a3 2 0 1 1-6 0 3 2 0 0 1 6 0zM14 14a3 2 0 1 1-6 0 3 2 0 0 1 6 0zM14 9a3 2 0 1 1-6 0 3 2 0 0 1 6 0zM14 19V3',
  // A letter, for the name of a note.
  letter: 'M5 19l7-15 7 15M8 13h8',
  // A neck with its strings and a fret, and a pipe with its holes.
  guitar: 'M5 3v18M12 3v18M19 3v18M5 9h14M5 16h14',
  recorder: 'M9 3h6v18H9zM12 8h.01M12 12h.01M12 16h.01',
  import: 'M12 3v12M7 10l5 5 5-5M4 16v4h16v-4',
  // An open book, seen from the front.
  book: 'M12 6.5C10 5 7 4.5 3 4.5v13c4 0 7 .5 9 2 2-1.5 5-2 9-2v-13c-4 0-7 .5-9 2zM12 6.5v13',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  fold: 'M6 9l6 6 6-6',
  // What goes down by itself.
  scroll: 'M6 5l6 6 6-6M6 13l6 6 6-6',
  // What is at its line opens further.
  opensOn: 'M9 6l6 6-6 6',
  // An arrow out of the app, for a link that leaves it.
  leaves: 'M7 17L17 7M9 7h8v8',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  // The names of chords over the words that are sung to them.
  song: 'M5 5h4M14 5h4M4 10h16M5 15h4M4 20h12',
  slur: 'M3 15c4-9 14-9 18 0',
  tie: 'M4 10c3 6 13 6 16 0',
  share: 'M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2',
  // One thing made into another.
  turnInto: 'M4 9h14M15 6l3 3-3 3M20 15H6M9 12l-3 3 3 3',
  // A box that is ticked.
  select: 'M4 4h16v16H4zM8 12l3 3 5-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  paste: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6M9 16h6',
  // A note cut in two, and two made one.
  split: 'M3 9h6v6H3zM15 9h6v6h-6zM12 4v16',
  join: 'M3 9h18v6H3zM8 4l4 3 4-3',
  // A measure added before another, and after it.
  addBefore: 'M12 6h9v12h-9zM6 9v6M3 12h6',
  addAfter: 'M3 6h9v12H3zM18 9v6M15 12h6',
} as const

export type IconName = keyof typeof PATHS

export function Icon(props: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill={props.name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[props.name]} />
    </svg>
  )
}
