// What the engine's output tells about how far it is.

const KEPT_LINES = 20

export class Progress {
  pagesDone = 0
  pages: number | undefined
  log: string[] = []

  readLine(line: string): void {
    this.log = [...this.log, line].slice(-KEPT_LINES)
    // Printed again, for some of the pages, if the engine has to be run
    // again; the first names every page of the job.
    const sheets = /Book reaching \w+ on sheets:\[(.*)\]/.exec(line)?.[1]
    if (sheets) this.pages ??= sheets.split('#').length - 1
    if (/\| End of Stub#\d+/.test(line)) this.pagesDone += 1
  }
}
