// Runs the Audiveris command.

import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export type EngineRun = {
  command: string
  args: string[]
  // Where the engine keeps its own log of the run.
  cacheDir?: string
  onLine?: (line: string) => void
  signal?: AbortSignal
}

// The engine reads files a stranger made, so it is given none of the
// service's own settings, its token above all.
function engineEnvironment(cacheDir: string | undefined): NodeJS.ProcessEnv {
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('OMR_')),
  )
  if (cacheDir) environment.XDG_CACHE_HOME = cacheDir
  return environment
}

// Resolves to the exit code, or to null when the engine was killed.
export function runEngine(run: EngineRun): Promise<number | null> {
  const { command, args, cacheDir, onLine, signal } = run
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const engine = spawn(command, args, {
      // The command may be a script that starts Java, so it leads a process
      // group of its own that can be killed whole.
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: engineEnvironment(cacheDir),
    })
    for (const stream of [engine.stdout, engine.stderr]) {
      createInterface({ input: stream }).on('line', (line) => onLine?.(line))
    }
    const kill = () => {
      const running = engine.exitCode === null && engine.signalCode === null
      if (engine.pid && running) process.kill(-engine.pid, 'SIGKILL')
    }
    signal?.addEventListener('abort', kill)
    engine.on('error', (error) => {
      signal?.removeEventListener('abort', kill)
      reject(error)
    })
    engine.on('close', (exitCode) => {
      signal?.removeEventListener('abort', kill)
      resolve(exitCode)
    })
  })
}

export async function readEngineVersion(command: string): Promise<string> {
  const output: string[] = []
  const exitCode = await runEngine({
    command,
    args: ['-version'],
    onLine: (line) => output.push(line),
  })
  const version = /^- Version: +(\S+)/m.exec(output.join('\n'))?.[1]
  if (exitCode !== 0 || !version) {
    throw new Error(
      `The engine did not tell its version (exit ${exitCode}):\n` +
        output.join('\n'),
    )
  }
  return version
}
