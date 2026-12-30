import type { Moment } from './moments.ts'

type Best = { runs: number; weakness: number; from: number }

function isAsGood(a: Best, b: Best | undefined): boolean {
  return (
    !b || a.runs < b.runs || (a.runs === b.runs && a.weakness <= b.weakness)
  )
}

// Splits moments into the fewest runs through which a hand can stay put, and
// gives where each starts. Of several ways that are as few, it is the one
// whose runs start at the strongest places of their measures, and then the
// one where the hand moves latest. `endsFrom` gives each place where a run
// from a start may end, which is one past its last moment; the moment at the
// start is always a run by itself.
export function fewestRuns(
  moments: Moment[],
  endsFrom: (start: number) => Iterable<number>,
): number[] {
  const best: (Best | undefined)[] = [{ runs: 0, weakness: 0, from: 0 }]
  for (const [start, moment] of moments.entries()) {
    const before = best[start]
    if (!before) throw new RangeError(`No run ends at moment ${start}`)
    const run = {
      runs: before.runs + 1,
      weakness: before.weakness + moment.weakness,
      from: start,
    }
    for (const end of endsFrom(start)) {
      if (isAsGood(run, best[end])) best[end] = run
    }
  }
  const starts: number[] = []
  for (let end = moments.length; end > 0; end = starts[0] ?? 0) {
    starts.unshift(best[end]?.from ?? 0)
  }
  return starts
}
