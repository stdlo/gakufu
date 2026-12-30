// The scores made from another.

import { nameThatFits, type Score } from '@gakufu/core'
import { newId, saveCopyOf } from './db.ts'

const NOT_STORED = 'The browser refused to store the score.'

// Stores a second score that is all the first is but its title, and resolves
// with its id.
export async function duplicate(score: Score): Promise<string> {
  const id = newId()
  const title = nameThatFits('title', `Copy of ${score.title}`)
  await saveCopyOf(score.id, { ...score, id, title }).catch(
    (error: unknown) => {
      throw new Error(NOT_STORED, { cause: error })
    },
  )
  return id
}
