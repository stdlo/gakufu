// How large something that is fetched or kept is, in words.
export function sizeOf(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}
