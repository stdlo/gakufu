import { useEffect } from 'react'

// The files that the system started the installed app with, as Chrome and Edge
// hand them over on a computer. TypeScript's own types have none of it yet.
type LaunchQueue = {
  setConsumer: (
    consumer: (launch: { files: FileSystemFileHandle[] }) => void,
  ) => void
}

declare global {
  interface Window {
    launchQueue?: LaunchQueue
  }
}

// Has a file opened that the installed app was started with, as by a double
// click on it on the desktop. Each has a window of its own, as the manifest
// asks, which starts at the library.
export function useFilesLaunched(
  open: (files: File[]) => void,
  refuse: (why: string) => void,
): void {
  useEffect(() => {
    window.launchQueue?.setConsumer(({ files }) => {
      Promise.all(files.map((file) => file.getFile())).then(
        open,
        (error: unknown) =>
          refuse(
            'The file could not be opened. ' +
              (error instanceof Error ? error.message : String(error)),
          ),
      )
    })
  })
}
