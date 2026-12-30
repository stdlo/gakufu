// What a function that reads or writes a song tells of besides its result: what
// it left out, or keeps in another way than it was given.

export type Told = {
  // For the person whose song it is, as "Finger numbers of chord shapes".
  what: string
  count: number
  // The first line of the text it is of, counted from 1.
  line?: number
}

export type Teller = {
  tell: (what: string, line?: number) => void
  told: Told[]
}

// The same thing told again is counted.
export function createTeller(): Teller {
  const told: Told[] = []
  return {
    told,
    tell(what, line) {
      const again = told.find((one) => one.what === what)
      if (again) again.count += 1
      else told.push({ what, count: 1, ...(line !== undefined && { line }) })
    },
  }
}
