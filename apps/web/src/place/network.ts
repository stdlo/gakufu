// Whether what the network carries is likely paid for by how much it is, as a
// phone's is, or its owner asked for little of it. Safari and Firefox don't say.
export function isPaidNetwork(): boolean {
  const connection: unknown =
    'connection' in navigator ? navigator.connection : undefined
  if (typeof connection !== 'object' || connection === null) return false
  return (
    ('type' in connection && connection.type === 'cellular') ||
    ('saveData' in connection && connection.saveData === true)
  )
}
