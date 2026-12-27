export type Settings = {
  token: string
  // The command that runs Audiveris.
  engine: string
  // The folder the service owns for job files.
  workDir: string
  port: number
  keepMinutes: number
  maxUploadMb: number
  // The one origin allowed to call the service from another one.
  allowedOrigin?: string
  // A folder of static files to serve at `/`: the built web app.
  webRoot?: string
}

// A timer can't wait longer than 2^31 milliseconds, just over this.
const MAX_KEEP_MINUTES = 35_000

export function readSettings(env: NodeJS.ProcessEnv): Settings {
  return {
    token: required(env, 'OMR_TOKEN'),
    engine: required(env, 'OMR_ENGINE'),
    workDir: required(env, 'OMR_WORK_DIR'),
    port: wholeNumber(env, 'OMR_PORT', 8717, 65_535),
    keepMinutes: wholeNumber(env, 'OMR_KEEP_MINUTES', 60, MAX_KEEP_MINUTES),
    maxUploadMb: wholeNumber(env, 'OMR_MAX_UPLOAD_MB', 50, 1000),
    allowedOrigin: env.OMR_ALLOWED_ORIGIN || undefined,
    webRoot: env.OMR_WEB_ROOT || undefined,
  }
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

function wholeNumber(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  max: number,
): number {
  const text = env[name]
  if (!text) return fallback
  const value = Number(text)
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be a whole number from 1 to ${max}`)
  }
  return value
}
