import type { Score } from '@gakufu/core'
import type { Page } from 'playwright'

// A score as the library has it stored, read from the browser's own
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

// The open score as the library has it once its page is hidden, which is
// when the editor saves at once: no test waits out the moment the editor
// leaves between a change and saving it by itself. Storage answers the read
// after the write, which was asked for first.
export async function savedScore(page: Page, title: string): Promise<Score> {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  return storedScore(page, title)
}
