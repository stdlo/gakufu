import { Icon } from '../icons.tsx'
import type { Sign } from './circles.ts'

// What stands in a choice, or on the button. The word for it is beside it.
export function SignOf({ sign }: { sign: Sign }) {
  if ('icon' in sign) return <Icon name={sign.icon} />
  if ('glyph' in sign) {
    return <span className={`glyph ${sign.kind}`}>{sign.glyph}</span>
  }
  return <span className="symbol">{sign.symbol}</span>
}
