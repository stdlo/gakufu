import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { setSpeed, useSpeed } from './playback.ts'
import { percentOf, steppedSpeed } from './speeds.ts'
import { Tool, type Run } from './Tool.tsx'

// What a finger has over the foot of the page while a passage repeats: how fast it
// goes, which is what it is practised with, and what ends it.
export function Repeating(props: { run: Run }) {
  const speed = useSpeed()
  const stepTo = (by: 1 | -1) => (
    <button
      className="tool"
      aria-label={by === 1 ? 'Faster' : 'Slower'}
      disabled={steppedSpeed(speed, by) === speed}
      onPointerDown={keepFocus}
      onClick={() => setSpeed(steppedSpeed(speed, by))}
    >
      <Icon name={by === 1 ? 'plus' : 'minus'} />
    </button>
  )
  return (
    <div className="saying repeating" data-lies-over="said">
      <span>Repeating</span>
      {stepTo(-1)}
      <output aria-label="Speed">{percentOf(speed)}</output>
      {stepTo(1)}
      <Tool id="repeat" run={props.run} text="Stop" />
    </div>
  )
}
