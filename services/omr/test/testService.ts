// Starts the real service on a free port for one test, with an engine that
// stands in for Audiveris.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { startService } from '../src/service.ts'
import { readSettings } from '../src/settings.ts'

export const TOKEN = 'a test token'

export type TestService = {
  url: string
  workDir: string
  stop: () => Promise<void>
}

export async function startTestService(
  t: TestContext,
  settings: NodeJS.ProcessEnv = {},
): Promise<TestService> {
  t.mock.method(console, 'log', () => {})
  const workDir = await mkdtemp(join(tmpdir(), 'gakufu-omr-'))
  const service = await startService({
    ...readSettings({
      OMR_TOKEN: TOKEN,
      OMR_ENGINE: join(import.meta.dirname, 'standInEngine.ts'),
      OMR_WORK_DIR: workDir,
      ...settings,
    }),
    port: 0,
  })
  // A test may stop the service itself, before the end stops it.
  let stopped: Promise<void> | undefined
  const stop = () => (stopped ??= service.stop())
  t.after(async () => {
    await stop()
    await rm(workDir, { recursive: true })
  })
  return { url: `http://127.0.0.1:${service.port}`, workDir, stop }
}
