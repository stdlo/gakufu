import type { Score } from '@gakufu/core'
import type { Page } from 'playwright'

// The score as the library has it saved, read from the browser's own
// storage once the editor's autosave has run. A deleted one is kept there for a
// while, and is not in the library.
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
            const found = all.result.find(
              (stored) => stored.title === wanted && !stored.deleted,
            )
            if (found) resolve(found.score)
            else reject(new Error(`No saved score is titled ${wanted}`))
          }
        }
      }),
    title,
  )
}
