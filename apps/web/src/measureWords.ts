// Measures by their printed numbers, in words.

export function measureWords(
  numbers: number[],
  first: number,
  last: number,
): string {
  if (numbers[first] === 0) return 'Pickup measure'
  return first === last
    ? `Measure ${numbers[first]}`
    : `Measures ${numbers[first]} to ${numbers[last]}`
}
