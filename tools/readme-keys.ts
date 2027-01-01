// Writes the README's "Keys" section from the app's table of commands:
// `node tools/readme-keys.ts`.

import { readFile, writeFile } from 'node:fs/promises'
import type { Command } from '../apps/web/src/command.ts'
import { COMMANDS } from '../apps/web/src/commands.ts'
import { MODE_WORD } from '../apps/web/src/editor.ts'
import { keyName } from '../apps/web/src/keyNames.ts'
import { asTool, keysOf, listed } from '../apps/web/src/lookup.ts'

export const README = new URL('../README.md', import.meta.url)

const HEADING = '### Keys\n'

const INTRO =
  'Every key, by the modes it works in; `?` opens Help with those used most ' +
  'in the mode you are in. Where a mode gives a key a meaning of its own, ' +
  'that is what the key does there. On a Mac, `⌘` is `Ctrl`.'

// Commands that work in the same modes, on the same instruments' staves,
// share a table under this heading.
function headingOf(command: Command): string {
  if (command.comparing) return 'Comparing with the page'
  if (command.in === 'any') return 'In every mode'
  if (command.reading) return 'While reading'
  if (command.in === undefined) return 'While editing, in every mode but View'
  const words = [command.in].flat().map((mode) => MODE_WORD[mode])
  const modes =
    words.length === 1 ? `${words[0]} mode` : `In ${listed('and', words)}`
  const staves = [command.on ?? []].flat()
  return staves.length === 0
    ? modes
    : `${modes}, on a ${listed('or', staves)} staff`
}

function table(heading: string, commands: Command[]): string {
  const rows = commands.map((command) => {
    const keys = keysOf(command).map((key) => `\`${keyName(key, 'Ctrl')}\``)
    return `| ${keys.join(' or ')} | ${command.title} |`
  })
  return [
    `#### ${heading}\n`,
    '| Key | What it does |',
    '| --- | --- |',
    ...rows,
    '',
  ].join('\n')
}

// Where the section starts in the README, and where the next one does.
function sectionIn(readme: string): { start: number; end: number } {
  const start = readme.indexOf(HEADING)
  const end = readme.indexOf('\n## ', start)
  if (start === -1 || end === -1) {
    throw new Error('README.md has no "### Keys" with a "##" heading after it')
  }
  return { start, end }
}

// The README with its section written anew.
export function withKeys(readme: string): string {
  const withKey = COMMANDS.filter((command) => keysOf(command).length > 0)
  const tables = [...Map.groupBy(withKey.map(asTool), headingOf)].map(
    ([heading, commands]) => table(heading, commands),
  )
  const { start, end } = sectionIn(readme)
  return (
    readme.slice(0, start) +
    [HEADING, `${INTRO}\n`, ...tables].join('\n') +
    readme.slice(end)
  )
}

if (import.meta.main) {
  await writeFile(README, withKeys(await readFile(README, 'utf8')))
}
