import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { importMusicXml, readMxl } from '@gakufu/core'
import { OmrClient } from '@gakufu/omr-client'
import { startTestService, TOKEN } from './testService.ts'

const { OMR_ENGINE } = process.env

test(
  'Audiveris reads a printed page',
  { skip: OMR_ENGINE ? false : 'OMR_ENGINE is not set', timeout: 300_000 },
  async (t) => {
    const { url } = await startTestService(t, { OMR_ENGINE })
    const client = new OmrClient(url, TOKEN)
    const pdf = await readFile(
      join(
        import.meta.dirname,
        '../../../fixtures/pdf/bach-minuet-bwv-anh-120.pdf',
      ),
    )
    const id = await client.start(new Blob([pdf]))
    let status = await client.status(id)
    while (status.state === 'queued' || status.state === 'running') {
      await sleep(200)
      status = await client.status(id)
    }
    assert.equal(status.state, 'done', status.error)
    assert.equal(status.pagesDone, 1)
    assert.equal(status.pages, 1)
    const { score } = importMusicXml(readMxl(await client.result(id)), id)
    assert.equal(score.measures.length, 30)
    const { pages } = await client.layout(id)
    assert.deepEqual(
      pages.map(({ measures }) => measures.map(({ measure }) => measure)),
      [[...score.measures.keys()]],
    )
  },
)
