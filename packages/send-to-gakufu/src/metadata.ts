// Where the app and this script are published.
export const GAKUFU = 'https://stdlo.github.io/gakufu/'

export const USERSCRIPT = 'send-to-gakufu.user.js'

// What a script manager reads at the top of the userscript. It installs a
// newer script by itself only when the version is higher.
export function metadataBlock(version: string): string {
  const address = GAKUFU + USERSCRIPT
  const lines = [
    ['name', 'Send to Gakufu'],
    ['namespace', GAKUFU],
    ['version', version],
    ['description', 'Opens the tab a page of Ultimate Guitar shows in Gakufu.'],
    ['match', 'https://tabs.ultimate-guitar.com/tab/*'],
    ['grant', 'none'],
    ['noframes', ''],
    ['run-at', 'document-idle'],
    ['homepageURL', GAKUFU],
    ['updateURL', address],
    ['downloadURL', address],
  ]
  return [
    '// ==UserScript==',
    ...lines.map(([name = '', value]) =>
      `// @${name.padEnd(12)} ${value}`.trimEnd(),
    ),
    '// ==/UserScript==',
    '',
  ].join('\n')
}
