import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { changelogHistory, commitDate } from './changelogHistory.ts'
import { readChangelog, type Changelog } from './src/changelog.ts'

const FILE = fileURLToPath(new URL('../../CHANGELOG.md', import.meta.url))
// What the app imports the list's address from.
const MODULE = 'virtual:changelog'
const RESOLVED = `\0${MODULE}`

// The commits whose builds were live, which GitHub's workflow asks for and
// gives. A build made elsewhere doesn't know them, and its list is counted from
// days alone.
const LIVE = process.env.LIVE_BUILDS?.split('\n')

// Makes the list of what changed from `CHANGELOG.md` and its history, puts it
// beside the app, to be fetched when it is first opened, and gives the app
// its address. The app is told the date of its own commit, and the last
// commit that brought a change.
export function changelogList(): Plugin {
  const history = changelogHistory(FILE, LIVE)
  const bringers = history?.bringers ?? []

  function list(): Changelog {
    const releases = readChangelog(readFileSync(FILE, 'utf8'))
    return {
      releases: releases.map(({ name, kinds }) => ({
        name,
        kinds: kinds.map((kind) => ({
          name: kind.name,
          changes: kind.changes.map((text) => ({
            text,
            broughtBy: history?.broughtBy.get(text),
          })),
        })),
      })),
      bringers,
      builds: history?.builds ?? [],
    }
  }

  let isBuild = false
  return {
    name: 'gakufu-changelog',
    config: () => ({
      define: {
        __BUILD_DATE__: JSON.stringify(commitDate(dirname(FILE))),
        __LAST_CHANGE__: JSON.stringify(
          bringers[history?.last ?? -1]?.name ?? null,
        ),
      },
    }),
    configResolved({ command }) {
      isBuild = command === 'build'
    },
    resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined
      const json = JSON.stringify(list())
      if (!isBuild) {
        this.addWatchFile(FILE)
        const address = `data:application/json,${encodeURIComponent(json)}`
        return `export default ${JSON.stringify(address)}`
      }
      const file = this.emitFile({
        type: 'asset',
        name: 'changelog.json',
        originalFileName: FILE,
        source: json,
      })
      return `export default import.meta.ROLLUP_FILE_URL_${file}`
    },
  }
}
