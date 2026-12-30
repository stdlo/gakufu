import { INK_COLOURS, INKS, type Ink } from '@gakufu/pages'
import { Icon } from '../icons.tsx'
import type { useScoreDress } from '../settings.ts'
import { keepFocus } from '../Tool.tsx'
import type { Sight } from './useSight.ts'
import type { Tools } from './useTools.ts'

const NAMES: Record<Ink, string> = { black: 'Black', red: 'Red', blue: 'Blue' }

// What is written with, over an edge of the pages: three inks, the eraser, and
// the ways back.
export function WritingTools(props: {
  tools: Tools
  edge: 'top' | 'bottom'
  // How the pages under them are dressed.
  shade: 'light' | 'dark'
  dress: ReturnType<typeof useScoreDress>
  // What of the pages is in sight while they are made larger.
  sight: Sight | undefined
  canUndo: boolean
  canRedo: boolean
  // The page that is cleared, by its name, where it has anything on it.
  clears: string | undefined
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
}) {
  const { tools, edge, sight, clears } = props
  const { ink, isErasing } = tools
  // As large as ever, in the middle of what is in sight.
  const place = sight && {
    left: (sight.left + sight.right) / 2,
    transform: `translateX(-50%) scale(${1 / sight.scale})`,
    transformOrigin: `50% ${edge === 'top' ? 0 : 100}%`,
    ...(edge === 'top'
      ? { top: sight.top }
      : { top: sight.bottom, bottom: 'auto', translate: '0 -100%' }),
  }
  const after = (run: () => void) => () => {
    run()
    tools.takeOut()
  }
  return (
    <div
      className="writing-tools"
      role="toolbar"
      aria-label="Writing"
      data-edge={edge}
      {...props.dress}
      style={place}
      onPointerDown={keepFocus}
    >
      {INKS.map((one) => (
        <button
          key={one}
          className="tool"
          aria-label={NAMES[one]}
          title={NAMES[one]}
          aria-pressed={!isErasing && ink === one}
          onClick={() => tools.writeWith(one)}
        >
          <span
            className="ink"
            style={{ backgroundColor: INK_COLOURS[one][props.shade] }}
          />
        </button>
      ))}
      <button
        className="tool"
        aria-label="Eraser"
        title="Eraser"
        aria-pressed={isErasing}
        onClick={tools.erase}
      >
        <Icon name="eraser" />
      </button>
      <button
        className="tool"
        aria-label="Undo"
        title="Undo (U)"
        disabled={!props.canUndo}
        onClick={after(props.onUndo)}
      >
        <Icon name="undo" />
      </button>
      <button
        className="tool"
        aria-label="Redo"
        title="Redo (Shift+U)"
        disabled={!props.canRedo}
        onClick={after(props.onRedo)}
      >
        <Icon name="redo" />
      </button>
      <button
        className="tool"
        aria-label={clears ? `Clear ${clears}` : 'Clear'}
        title={clears ? `Clear ${clears}` : 'Clear'}
        disabled={!clears}
        onClick={after(props.onClear)}
      >
        Clear
      </button>
      {tools.isByHand && (
        <button
          className="tool primary"
          onClick={() => tools.writeByHand(false)}
        >
          Done
        </button>
      )}
    </div>
  )
}
