import { useEffect } from 'react'

// Has files that are dropped anywhere on the page opened, where the browser
// would otherwise leave the app to show or download them. Nothing listens
// while there is nothing to open them.
export function useFilesDropped(
  open: ((files: File[]) => void) | undefined,
): void {
  useEffect(() => {
    if (!open) return undefined
    const allow = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    const drop = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])]
      if (files.length === 0) return
      event.preventDefault()
      open(files)
    }
    window.addEventListener('dragover', allow)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', allow)
      window.removeEventListener('drop', drop)
    }
  })
}
