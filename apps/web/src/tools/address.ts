// The address of the tools, each of which has its own under it.
export const TOOLS = '#/tools'

export function isInTools(hash: string): boolean {
  return hash === TOOLS || hash.startsWith(`${TOOLS}/`)
}
