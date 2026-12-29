// What changed in the app, as the repository's `CHANGELOG.md` says it.

// The changes under one heading of the file, such as "Unreleased", each
// under the kind of thing it changed, the newest first.
export type Release = {
  name: string
  kinds: { name: string; changes: string[] }[]
}

// Reads the file: a `## ` line names a release, a `### ` line a kind of
// change, and a `- ` line is one change. A change before any kind is under
// a kind with no name. Everything else is the file's own words to whoever
// writes it.
export function readChangelog(markdown: string): Release[] {
  const releases: Release[] = []
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) {
      releases.push({ name: line.slice(3).trim(), kinds: [] })
      continue
    }
    const release = releases.at(-1)
    if (!release) continue
    if (line.startsWith('### ')) {
      release.kinds.push({ name: line.slice(4).trim(), changes: [] })
    } else if (line.startsWith('- ')) {
      if (release.kinds.length === 0)
        release.kinds.push({ name: '', changes: [] })
      release.kinds.at(-1)?.changes.push(line.slice(2).trim())
    }
  }
  return releases
}
