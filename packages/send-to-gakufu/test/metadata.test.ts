import assert from 'node:assert/strict'
import { test } from 'node:test'
import { metadataBlock } from '../src/metadata.ts'

// Whether a script manager runs the script on a page, as `@match` says.
function runsOn(address: string): boolean {
  const patterns = [...metadataBlock('1.2.3').matchAll(/^\/\/ @match +(.+)$/gm)]
  return patterns.some(([, pattern = '']) => {
    const parts = pattern.split('*').map((part) => part.replaceAll('.', '\\.'))
    return new RegExp(`^${parts.join('.*')}$`).test(address)
  })
}

test('a script manager is told the script’s name and version, that it needs no permission, and where it is updated from', () => {
  assert.equal(
    metadataBlock('1.2.3'),
    `// ==UserScript==
// @name         Send to Gakufu
// @namespace    https://stdlo.github.io/gakufu/
// @version      1.2.3
// @description  Opens the tab a page of Ultimate Guitar shows in Gakufu.
// @match        https://tabs.ultimate-guitar.com/tab/*
// @grant        none
// @noframes
// @run-at       document-idle
// @homepageURL  https://stdlo.github.io/gakufu/
// @updateURL    https://stdlo.github.io/gakufu/send-to-gakufu.user.js
// @downloadURL  https://stdlo.github.io/gakufu/send-to-gakufu.user.js
// ==/UserScript==
`,
  )
})

test('the script runs on the pages of tabs alone', () => {
  const site = 'ultimate-guitar.com'
  assert.ok(runsOn(`https://tabs.${site}/tab/the-tea-towels/kettle-tabs-1`))
  assert.ok(!runsOn(`https://tabs.${site}/`))
  assert.ok(!runsOn(`https://www.${site}/explore`))
  assert.ok(!runsOn(`https://www.${site}/search.php?value=/tab/kettle`))
  assert.ok(!runsOn(`https://${site}.example.com/tab/kettle-tabs-1`))
  assert.ok(!runsOn('https://musescore.com/user/1/scores/1'))
})
