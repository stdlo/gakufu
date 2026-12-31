import { INK_COLOURS, INKS, type Ink } from '@gakufu/pages'
import { useRef } from 'react'
import { Icon } from '../icons.tsx'
import type { useScoreDress } from '../settings.ts'
import { keepFocus } from '../keepFocus.ts'
import type { Hand } from '../useHand.ts'
import type { Sight } from './useSight.ts'
import type { Tools } from './useTools.ts'
import { SLIP } from './useTouch.ts'

const NAMES: Record<Ink, string> = { black: 'Black', red: 'Red', blue: 'Blue' }

// What is written with, over an edge of the pages: three inks, the eraser, and
// the ways back. They give way to what is written: only a press that stays
// where it came down is theirs.
export function WritingTools(props: {
  tools: Tools
  hand: Hand
  edge: 'top' | 'bottom'
  // How the pages under them are dressed.
  shade: 'light' | 'dark'
  dress: ReturnType<typeof useScoreDress>
  // What of what they stand on is in sight where the browser has zoomed it.
  zoomed: Sight | undefined
  canUndo: boolean
  canRedo: boolean
  // The page that is cleared, by its name, where it has anything on it.
  clears: string | undefined
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
  // The pencil came down on them and drew a line from there.
  onDrawnFrom: (start: React.PointerEvent, now: React.PointerEvent) => void
}) {
  const { tools, edge, zoomed, clears } = props
  const { ink, isErasing } = tools
  // As large as ever, in the middle of what is in sight.
  const place = zoomed && {
    left: (zoomed.left + zoomed.right) / 2,
    transform: `translateX(-50%) scale(${1 / zoomed.scale})`,
    transformOrigin: `50% ${edge === 'top' ? 0 : 100}%`,
    ...(edge === 'top'
      ? { top: zoomed.top }
      : { top: zoomed.bottom, bottom: 'auto', translate: '0 -100%' }),
  }
  const start = useRef<React.PointerEvent>(undefined)
  // The last press moved too far to be one.
  const hasSlipped = useRef(false)

  function onPointerDown(event: React.PointerEvent) {
    keepFocus(event)
    if (props.hand.isHand(event.nativeEvent)) return
    // Its moves are then told here wherever it goes, and its click is still the
    // button's.
    const { target, currentTarget, pointerId } = event
    const button = target instanceof Element && target.closest('button')
    ;(button || currentTarget).setPointerCapture(pointerId)
    start.current = event
    hasSlipped.current = false
  }
  function onPointerMove(event: React.PointerEvent) {
    const from = start.current
    if (from?.pointerId !== event.pointerId) return
    const across = event.clientX - from.clientX
    const down = event.clientY - from.clientY
    if (Math.hypot(across, down) * (zoomed?.scale ?? 1) <= SLIP) return
    start.current = undefined
    hasSlipped.current = true
    if (event.pointerType === 'pen') props.onDrawnFrom(from, event)
  }
  function onPointerUp() {
    start.current = undefined
  }
  // A key's press of a button has no count of clicks, and never slips.
  function onClickCapture(event: React.MouseEvent) {
    if (hasSlipped.current && event.detail > 0) event.stopPropagation()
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
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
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
