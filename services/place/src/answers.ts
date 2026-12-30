// What a place answers with: JSON, bytes, or a refusal, each of which a page
// of any site can read.

import { PROTOCOL, type Refused } from '@gakufu/place/protocol'

// Any page may ask: nothing here is allowed by a cookie, only by a
// signature, which a page of another site cannot make.
export const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, If-Match, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
}

// An answer of no, with why.
export class Refusal extends Error {
  readonly status: number
  readonly more: Pick<Refused, 'reason' | 'rev'>
  constructor(
    status: number,
    why: string,
    more: Pick<Refused, 'reason' | 'rev'> = {},
  ) {
    super(why)
    this.status = status
    this.more = more
  }
}

// The answer that refuses a request, which a page of any site can read.
export function refused(
  status: number,
  why: string,
  more: Pick<Refused, 'reason' | 'rev'> = {},
): Response {
  const body: Refused = { error: why, protocol: PROTOCOL, ...more }
  return json(body, status)
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
  })
}

export function bytes(
  body: Uint8Array<ArrayBuffer>,
  rev?: number,
  status = 200,
): Response {
  return new Response(body, {
    status,
    headers: {
      ...HEADERS,
      'Content-Type': 'application/octet-stream',
      ...(rev !== undefined && { ETag: `"${rev}"` }),
    },
  })
}

// A BLOB as bytes, as whichever SQLite read it: Node's gives bytes, and
// D1 a list of numbers.
export function bytesOf(blob: unknown): Uint8Array<ArrayBuffer> {
  if (blob instanceof Uint8Array) return new Uint8Array(blob)
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob)
  if (Array.isArray(blob)) return Uint8Array.from(blob)
  throw new Error('A stored body is not bytes')
}
