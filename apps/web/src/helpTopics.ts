// The entries of Help on how things work, by their titles, which name the “?”
// that opens Help at one too, where there is one. What each says is in
// `helpTopicLines.ts`, which is fetched with Help and not with the library.

export const TOPIC_NAMES = [
  'keeping',
  'place',
  'files',
  'sounds',
  'importedSounds',
  'silence',
  'repeating',
  'keys',
  'tab',
  'pdf',
  'pages',
  'playIn',
  'line',
  'words',
  'marks',
  'checking',
  'lists',
  'reading',
  'hands',
] as const

export type Topic = (typeof TOPIC_NAMES)[number]

export const TOPICS: Record<Topic, { title: string }> = {
  keeping: { title: 'Keeping scores' },
  place: { title: 'A place for scores' },
  files: { title: 'Files that open' },
  sounds: { title: 'Sounds' },
  importedSounds: { title: 'Importing a sound' },
  silence: { title: 'When Play does nothing' },
  repeating: { title: 'Repeating a passage' },
  keys: { title: 'Keys being tried' },
  tab: { title: 'Pasting a tab' },
  pdf: { title: 'Reading a PDF' },
  pages: { title: 'Books kept as pages' },
  playIn: { title: 'Playing in' },
  line: { title: 'The typed line' },
  marks: { title: 'How marks are played' },
  words: { title: 'Words as text' },
  checking: { title: 'Checking a score' },
  lists: { title: 'Lists' },
  reading: { title: 'Reading' },
  hands: { title: 'The hand' },
}
