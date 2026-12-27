// A recognition that can't succeed, with a sentence for the user.
export class RecognitionError extends Error {
  override name = 'RecognitionError'
}

// What each line of the engine's output means for the user. The first that
// is found is the one told, so the more exact ones come first.
const CAUSES: [pattern: RegExp, sentence: string][] = [
  [
    /InvalidPasswordException/,
    'The PDF is locked with a password. Save a copy without one and import that.',
  ],
  [
    /Cannot find a loader/,
    'The file could not be opened. It may be damaged: save it again as a PDF and import that.',
  ],
  [
    /OutOfMemoryError/,
    'The engine ran out of memory. Import fewer pages at a time.',
  ],
  [
    /Too large image/,
    'The pages are too large to read. Scan them at 300 dots an inch and import that.',
  ],
  [/No sheet #/, 'The file does not have the pages you chose.'],
  [
    /No system found|flagged as invalid|too low interline/,
    'No music was found on the pages. They may be title pages or text, or too blurred for the engine to see staff lines.',
  ],
]

export function explainFailure(engineOutput: string[]): RecognitionError {
  const cause = CAUSES.find(([pattern]) =>
    engineOutput.some((line) => pattern.test(line)),
  )
  return new RecognitionError(
    cause?.[1] ??
      'The engine stopped before it had read the music. Its last lines may say why.',
  )
}
