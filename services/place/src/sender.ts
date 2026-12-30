// Whose try an invite code is counted as. A place counts tries by the
// network they came from, and holds only a hash of it.

import { sha256Hex, utf8 } from '@gakufu/place/protocol'

// What every sender with no address to go by is counted as, together.
const NOT_KNOWN = 'not known'

// The part of an address that is one sender's: the whole of an IPv4 one,
// and the first half of an IPv6 one, since whoever has one of those has
// every address with the same first half.
function networkOf(address: string): string {
  // Node writes an IPv4 address this way on a socket that takes both kinds.
  const ipv4 = /^(?:::ffff:)?([\d.]+)$/i.exec(address)?.[1]
  if (ipv4) return ipv4
  const [withoutZone] = address.split('%')
  // As a URL's host, an address is always written in the same way.
  const host = URL.parse(`http://[${withoutZone}]`)?.hostname
  if (!host) return NOT_KNOWN
  const [start = [], end = []] = host
    .slice(1, -1)
    .split('::')
    .map((side) => side.split(':').filter((group) => group !== ''))
  const zeros = Array.from({ length: 8 - start.length - end.length }, () => '0')
  return [...start, ...zeros, ...end].slice(0, 4).join(':')
}

export function senderOf(address: string | undefined): Promise<string> {
  return sha256Hex(utf8(networkOf(address ?? '')))
}
