// Whether two values of a song are the same, in whatever order their fields
// were set.
export function areSame(one: unknown, other: unknown): boolean {
  if (typeof one !== 'object' || typeof other !== 'object') return one === other
  if (one === null || other === null) return one === other
  const fields = Object.entries(one).filter(([, value]) => value !== undefined)
  const others = new Map(
    Object.entries(other).filter(([, value]) => value !== undefined),
  )
  return (
    fields.length === others.size &&
    fields.every(([name, value]) => areSame(value, others.get(name)))
  )
}
