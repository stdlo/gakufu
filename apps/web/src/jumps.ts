// What is said of a score whose jumps, such as a D.S., cannot be followed.

import { jumpProblem, type Score } from '@gakufu/core'

function straightThrough(problem: string): string {
  return `This score is played straight through: ${problem}`
}

// Why a score is played straight through, or nothing when its jumps are
// followed or it has none.
export function jumpNotice({ measures }: Score): string | undefined {
  const problem = jumpProblem(measures)
  return problem && straightThrough(problem)
}

// The same once a change has made it so, and nothing when it was so before.
export function brokenJump(before: Score, after: Score): string | undefined {
  if (before.measures === after.measures) return undefined
  const notice = jumpNotice(after)
  return notice === jumpNotice(before) ? undefined : notice
}
