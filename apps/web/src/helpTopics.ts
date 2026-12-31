// The entries of Help that say how things work, by their titles. What each
// says is in `helpTopicLines.ts`, which is fetched with Help and not with the
// library.

export const TOPIC_NAMES = [
  'library',
  'keeping',
  'place',
  'files',
  'sounds',
  'importedSounds',
  'silence',
  'repeating',
  'keys',
  'touch',
  'circle',
  'tab',
  'pdf',
  'pages',
  'song',
  'playIn',
  'line',
  'words',
  'marks',
  'issues',
  'lists',
  'reading',
  'hands',
  'piano',
] as const

export type Topic = (typeof TOPIC_NAMES)[number]

export const TOPICS: Record<Topic, { title: string }> = {
  library: { title: 'The library' },
  keeping: { title: 'Keeping scores' },
  place: { title: 'Syncing' },
  files: { title: 'Files that open' },
  sounds: { title: 'Sounds' },
  importedSounds: { title: 'Importing a sound' },
  silence: { title: 'When Play does nothing' },
  repeating: { title: 'Repeating a passage' },
  keys: { title: 'Keys being tried' },
  touch: { title: 'By touch' },
  circle: { title: 'The circle menu' },
  tab: { title: 'Pasting a tab' },
  pdf: { title: 'Reading a PDF' },
  pages: { title: 'Books kept as pages' },
  song: { title: 'Songs' },
  playIn: { title: 'Playing in' },
  line: { title: 'The typed line' },
  marks: { title: 'How marks are played' },
  words: { title: 'Words as text' },
  issues: { title: 'Issues' },
  lists: { title: 'Lists' },
  reading: { title: 'Reading' },
  hands: { title: 'The hand' },
  piano: { title: 'The piano' },
}
