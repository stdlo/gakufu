import { fileURLToPath } from 'node:url'
import { metadataBlock, USERSCRIPT } from '@gakufu/send-to-gakufu'
import { build, type Plugin } from 'vite'
import scriptPackage from '../../packages/send-to-gakufu/package.json' with { type: 'json' }

const BOOKMARKLET = 'send-to-gakufu.bookmarklet.txt'
// What the app imports the bookmark's address from.
const MODULE = 'virtual:bookmarklet'
const RESOLVED = `\0${MODULE}`

// One of the script's two entries with all it imports, as one plain script.
async function bundled(entry: string, minify: boolean): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      write: false,
      minify,
      lib: {
        entry: fileURLToPath(
          new URL(
            `../../packages/send-to-gakufu/src/${entry}.ts`,
            import.meta.url,
          ),
        ),
        formats: ['iife'],
        name: 'sendToGakufu',
      },
    },
  })
  const [output] = [result].flat()
  const chunk = output && 'output' in output ? output.output[0] : undefined
  if (!chunk) throw new Error(`${entry} was not built`)
  return chunk.code
}

// The script is left readable, for whoever looks at what they install. A
// higher number of GitHub's workflow makes a higher version, which is what has
// a script manager take the new one.
async function userscript(): Promise<string> {
  const run = process.env.GITHUB_RUN_NUMBER ?? '0'
  const code = await bundled('userscript', false)
  return `${metadataBlock(`${scriptPackage.version}.${run}`)}\n${code}`
}

// What an address has another use for, or a browser takes out of it: `%`
// starts a code, `#` a fragment, and an address has no line ends.
const ESCAPES = { '%': '\\x25', '#': '\\x23', '\n': '\\n' }

// The same script as a bookmark's address. `void` keeps the page, which an
// address with a result would replace. The minified script has the characters
// above only in its texts, where an escape means the same. In the Shortcuts
// app the whole of it is a script too, where `javascript:` is a label.
async function bookmarklet(): Promise<string> {
  let code = (await bundled('bookmarklet', true)).trim().replace(/;$/, '')
  for (const [character, escape] of Object.entries(ESCAPES)) {
    code = code.replaceAll(character, escape)
  }
  return `javascript:void ${code}`
}

// Builds “Send to Gakufu” beside the app, and gives the app the bookmark's
// address.
export function sendToGakufu(): Plugin {
  // Built once, for the app and for the file beside it.
  let address: Promise<string> | undefined
  const bookmarkAddress = () => (address ??= bookmarklet())
  return {
    name: 'gakufu-send-to-gakufu',
    resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
    async load(id) {
      if (id !== RESOLVED) return undefined
      return `export default ${JSON.stringify(await bookmarkAddress())}`
    },
    async generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: USERSCRIPT,
        source: await userscript(),
      })
      this.emitFile({
        type: 'asset',
        fileName: BOOKMARKLET,
        source: await bookmarkAddress(),
      })
    },
  }
}
