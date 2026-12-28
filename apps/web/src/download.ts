// Hands the browser a file to save.

// The address of the file handed over last. It is given up only when the
// next one is made: Safari on a phone asks before it saves, and reads the
// file after the answer.
let lastUrl: string | undefined

// The name a score's file gets, from its title.
export function fileName(title: string): string {
  return title.trim() || 'Untitled'
}

export function download(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  type: string,
): void {
  if (lastUrl) URL.revokeObjectURL(lastUrl)
  lastUrl = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = lastUrl
  link.download = name
  link.click()
}
