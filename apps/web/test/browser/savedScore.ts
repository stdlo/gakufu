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

// Waits until a score that was stored has been deleted, which leaves it in
// storage marked as that. Each reading begins once the last has ended, so
// what the page writes meanwhile has its turn between them. The page does
// the waiting, since `waitForFunction` takes a promise for a yes.
export async function scoreDeleted(page: Page, title: string): Promise<void> {
  await page.evaluate(
    (wanted) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = () => {
            const all = request.result
              .transaction('scores')
              .objectStore('scores')
              .getAll()
            all.onsuccess = () => {
              const isDeleted = all.result.some(
                (stored) => stored.title === wanted && stored.deleted,
              )
              if (isDeleted) resolve()
              else read()
            }
          }
          read()
        }
      }),
    title,
  )
}

// Where the browser keeps anything that names a score by its id, in order:
// the stores of every database, and the keys of what is stored beside them.
export function keptOf(page: Page, id: string): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    const found = [localStorage, sessionStorage]
      .flatMap((storage) => Object.entries(storage))
      .filter((entry) => entry.join().includes(wanted))
      .map(([key]) => key)
    for (const { name = '' } of await indexedDB.databases()) {
      await new Promise<void>((resolve) => {
        const request = indexedDB.open(name)
        request.onsuccess = () => {
          const database = request.result
          const stores = [...database.objectStoreNames]
          const read = database.transaction(stores)
          for (const store of stores) {
            const all = read.objectStore(store).getAll()
            all.onsuccess = () => {
              if (JSON.stringify(all.result).includes(wanted)) found.push(store)
            }
          }
          read.oncomplete = () => {
            database.close()
            resolve()
          }
        }
      })
    }
    return found.toSorted()
  }, id)
}

// The open score as the library has it once its page is hidden, which is
// when the editor saves at once: no test waits out the moment the editor
// leaves between a change and saving it by itself. Storage answers the read
// after the write, which was asked for first.
export async function savedScore(page: Page, title: string): Promise<Score> {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  return storedScore(page, title)
}
