// The address of the tools, each of which has its own under it.
export const TOOLS = '#/tools'
// Where a take that was played into a score is put right.
export const PLAYED_IN = `${TOOLS}/play-in`

export function isInTools(hash: string): boolean {
  return hash === TOOLS || hash.startsWith(`${TOOLS}/`)
}
