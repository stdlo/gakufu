// Whose turn it is at the place among the tabs of one browser, with this
// process as every tab: the lock is the browser's own, and so shared.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inTurn, takeTurn } from '../src/place/turns.ts'

// Lets what waits on the lock go on as far as it can.
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}

// A tab that never ends its turn, as one the browser has suspended. It
// resolves `taken` when the turn is taken from it.
function suspendedTab(): Promise<void> {
  const taken = Promise.withResolvers<void>()
  void inTurn(
    (wasTaken) =>
      new Promise<void>(() => {
        wasTaken.addEventListener('abort', () => taken.resolve())
      }),
  )
  return taken.promise
}

test('a tab waits for its turn, and takes it from a tab that has kept it longer than a running tab does', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const taken = suspendedTab()
  await settle()
  let did = ''
  const waiting = inTurn(async () => {
    did += 'second'
  })
  const after = inTurn(async () => {
    did += ', third'
  })
  t.mock.timers.tick(2 * 60_000)
  await settle()
  assert.equal(did, '')

  t.mock.timers.tick(60_000)
  await taken
  await Promise.all([waiting, after])
  assert.equal(did, 'second, third')
})

test('leaving takes the turn at once from a tab that never ends its own, and the tabs after it have theirs', async () => {
  const taken = suspendedTab()
  await settle()
  let did = ''
  await takeTurn(async () => {
    did += 'left'
  })
  await taken
  await inTurn(async () => {
    did += ', next'
  })
  assert.equal(did, 'left, next')
})

test('work that fails in its turn fails as itself, and the turn passes on', async () => {
  await assert.rejects(
    inTurn(async () => {
      throw new Error('The work failed')
    }),
    { message: 'The work failed' },
  )
  assert.equal(await inTurn(async () => 'next'), 'next')
})
