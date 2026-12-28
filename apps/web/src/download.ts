// The name a score's file gets, from its title.
export function fileName(title: string): string {
  return title.trim() || 'Untitled'
}

// Hands the browser a file to save. The file's address is never given up:
// Safari on a phone asks before it saves and reads the file after the
// answer, which may take any time. The browser frees it with the page.
export function download(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  type: string,
): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
}
