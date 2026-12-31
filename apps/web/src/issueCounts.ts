// Counts the issues that are left in the scores that were read from pages, for
// their rows in the library.

import { library, run, type Listed, type Stored } from './db.ts'
import { issuesOf } from './issues.ts'
import { markOf } from './stored.ts'

// Keeps how many issues a score has on the library's list, unless the score was
// stored again since it was read. Resolves with whether it was kept.
async function keepCount(stored: Stored, issues: number): Promise<boolean> {
  const database = await library()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('listed', 'readwrite')
    const store = transaction.objectStore('listed')
    const read: IDBRequest<Listed | undefined> = store.get(stored.id)
    let isKept = false
    read.onsuccess = () => {
      const listed = read.result
      if (!listed || markOf(listed) !== markOf(stored)) return
      try {
        store.put({ ...listed, issues })
        isKept = true
      } catch (error) {
        // Thrown in here, it would be an error of the page's that nothing meets.
        reject(error)
      }
    }
    transaction.oncomplete = () => resolve(isKept)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Counts those of each score, one after another, so that no more than one is in
// memory. Resolves with whether the library's list says more than it did.
export async function countIssues(ids: string[]): Promise<boolean> {
  let isAnyKept = false
  for (const id of ids) {
    const stored = await run<Stored | undefined>(
      'scores',
      'readonly',
      (store) => store.get(id),
    )
    if (!stored) continue
    const isKept = await keepCount(stored, issuesOf(stored.score).length)
    isAnyKept ||= isKept
  }
  return isAnyKept
}
