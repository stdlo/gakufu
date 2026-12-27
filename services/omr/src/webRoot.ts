// Serves the built web app's files.

import { readFile, realpath } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}

export type WebFile = { content: Uint8Array; type: string }

// The file at a URL path, or undefined when the root holds none there.
export async function readWebFile(
  webRoot: string,
  urlPath: string,
): Promise<WebFile | undefined> {
  try {
    const wanted = decodeURIComponent(urlPath)
    // Real paths, so neither `..` nor a symbolic link leads out of the root.
    const root = await realpath(webRoot)
    const file = await realpath(
      join(root, wanted.endsWith('/') ? `${wanted}index.html` : wanted),
    )
    if (!file.startsWith(root + sep)) return undefined
    return {
      content: await readFile(file),
      type: CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
    }
  } catch (error) {
    if (isNoSuchFile(error)) return undefined
    throw error
  }
}

function isNoSuchFile(error: unknown): boolean {
  if (error instanceof URIError) return true
  const code = error instanceof Error && 'code' in error ? error.code : ''
  // The last is what a path holding a null byte gives.
  return ['ENOENT', 'ENOTDIR', 'EISDIR', 'ERR_INVALID_ARG_VALUE'].includes(
    String(code),
  )
}
