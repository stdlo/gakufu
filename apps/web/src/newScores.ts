// The scores made from another: a copy of the whole of it, and a part of it
// alone.

import { textThatFits, type Score } from '@gakufu/core'
import { newId, saveCopyOf, saveScore, standBeside } from './db.ts'

const NOT_STORED = 'The browser refused to store the score.'

function refuseToStore(error: unknown): never {
  throw new Error(NOT_STORED, { cause: error })
}

// Stores a second score that is all the first is but its title, and resolves
// with its id.
export async function duplicate(score: Score): Promise<string> {
  const id = newId()
  const title = textThatFits('title', `Copy of ${score.title}`)
  await saveCopyOf(score.id, { ...score, id, title }).catch(refuseToStore)
  await standBeside(score.id, id).catch(refuseToStore)
  return id
}

// Stores a part taken out of a score, named after it and what was taken, and
// resolves with its id. The part has the id of the score it was taken from.
export async function keepPart(part: Score, named: string): Promise<string> {
  const id = newId()
  const title = textThatFits('title', `${part.title} (${named})`)
  await saveScore({ ...part, id, title }).catch(refuseToStore)
  await standBeside(part.id, id).catch(refuseToStore)
  return id
}
