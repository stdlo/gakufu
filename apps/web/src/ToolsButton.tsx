import { Icon } from './icons.tsx'
import { TOOLS } from './tools/address.ts'

// The way to the tools: on the library's top line with its sign, and at the
// foot of Options where a score, a song, or a book is open, in words.
export function ToolsButton({ hasIcon = false }: { hasIcon?: boolean }) {
  return (
    <button
      type="button"
      className={hasIcon ? 'tools-opener' : 'tool'}
      aria-description="Tuner, metronome, and Record"
      onClick={() => {
        location.hash = TOOLS
      }}
    >
      {hasIcon && <Icon name="metronome" />}
      <span>Tools</span>
    </button>
  )
}
