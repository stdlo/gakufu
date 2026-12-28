import type { Score } from '@gakufu/core'
import type { Page } from 'playwright'

// The score as the library has it saved, read from the browser's own
// storage once the editor's autosave has run.
export async function savedScore(page: Page, title: string): Promise<Score> {
  await page.waitForTimeout(700)
  return page.evaluate(
    (wanted) =>
      new Promise<Score>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const all = request.result
            .transaction('scores')
            .objectStore('scores')
            .getAll()
          all.onsuccess = () => {
            const found = all.result.find((stored) => stored.title === wanted)
            if (found) resolve(found.score)
            else reject(new Error(`No saved score is titled ${wanted}`))
          }
        }
      }),
    title,
  )
}
