// Finding a thing by typing, which the menus of the editing bar and Find do in
// this one way.

// What a thing is found by.
export type Findable = {
  title: string
  // A word or two for it on a button, and a finger's.
  name?: string | undefined
  byTouch?: string | undefined
  // What is typed for it on the Find line.
  typed?: string | undefined
  // What it was called before.
  formerly?: string[] | undefined
  // The word it is best known by, where that is not its name.
  knownAs?: string | undefined
  // What else it is called.
  words?: string | undefined
}

// Words as they are compared: with no capitals, dots, or extra spaces, and
// with the signs for a sharp and a flat that a keyboard has.
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('.', '')
    .replaceAll('♯', '#')
    .replaceAll('♭', 'b')
    .trim()
    .replaceAll(/\s+/g, ' ')
}

function beginsWords(said: string, words: string[]): boolean {
  const spaced = ` ${said.replaceAll(/[:,()-]+/g, ' ')}`
  return words.every((word) => spaced.includes(` ${word}`))
}

// How near a thing is to what is typed, 0 the nearest: it is called just that
// or best known by it, what it is called begins with those words, or with those
// letters, or each word typed begins one of its name, or one of what else it is
// called. Nothing where it is not.
export function howFar(one: Findable, text: string): number | undefined {
  const typed = plain(text)
  const words = typed.split(' ')
  const names = [one.typed, one.title, one.name, one.byTouch, one.formerly]
    .flat()
    .filter((name) => name !== undefined)
    .map(plain)
  const also = plain(one.words ?? '')
  if (names.includes(typed) || one.knownAs === typed) return 0
  if (names.some((name) => name.startsWith(`${typed} `))) return 1
  if (names.some((name) => name.startsWith(typed))) return 2
  if (names.some((name) => beginsWords(name, words))) return 3
  return beginsWords([...names, also].join(' '), words) ? 4 : undefined
}

// The things that what is typed may mean, the nearest first. Those as near as
// one another stay in the order they are given in.
export function found<Thing extends Findable>(
  things: Thing[],
  text: string,
): Thing[] {
  if (plain(text) === '') return things
  return things
    .map((thing) => ({ thing, far: howFar(thing, text) }))
    .filter(({ far }) => far !== undefined)
    .toSorted((a, b) => (a.far ?? 0) - (b.far ?? 0))
    .map(({ thing }) => thing)
}
