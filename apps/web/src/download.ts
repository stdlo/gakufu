// Hands the browser a file to save.

// The name a score's file gets, from its title.
export function fileName(title: string): string {
  return title.trim() || 'Untitled'
}

export function download(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  type: string,
): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
