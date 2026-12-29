import type { Score } from '@gakufu/core'
import type { Page } from 'playwright'

// The score as the library has it stored now, read from the browser's own
// storage. A deleted one is kept there for a while, and is not in the
// library.
export function storedScore(page: Page, title: string): Promise<Score> {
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

// The score as the library has it saved once the editor's autosave has run.
export async function savedScore(page: Page, title: string): Promise<Score> {
  await page.waitForTimeout(700)
  return storedScore(page, title)
}
