import type { IconName } from './icons.tsx'
import { usePlaying, useWaiting } from './playback.ts'
import { Tool, type Run } from './Tool.tsx'

// The button that plays the score or, where `fromHere` is set, plays it from
// what is selected. It says when that waits for its sounds to load, and a press
// then calls it off, as one while it plays pauses it.
export function PlayTool(props: {
  run: Run
  fromHere?: boolean
  // Whether its word stands on it, as on the bar at the foot.
  hasWord?: boolean
}) {
  const isPlaying = usePlaying()
  const isWaiting = useWaiting()
  const id = props.fromHere && !isPlaying && !isWaiting ? 'playFrom' : 'play'
  const [icon, label]: [IconName, string] = isWaiting
    ? ['loading', 'Loading']
    : isPlaying
      ? ['pause', 'Pause']
      : ['play', 'Play']
  return (
    <Tool
      id={id}
      run={props.run}
      icon={icon}
      {...(props.hasWord ? { text: label } : { label })}
    />
  )
}
