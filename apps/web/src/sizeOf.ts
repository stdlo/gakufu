// How large something that is fetched or kept is, in words.
export function sizeOf(bytes: number): string {
  return `${megabytes(bytes)} MB`
}

// The same with no unit, for how much of a size has come.
export function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(1)
}
