// Whether a finger changes the score by the circle of choices. It is offered
// while it is being tried, and whoever is offered it can go without it on a
// device.

import { isTried, useTried } from '../features.ts'
import { getSettings, useSettings } from '../settings.ts'

export function hasCircle(): boolean {
  return isTried('circleMenu') && getSettings().circle === 'on'
}

// Whether a right click opens the circle too, where it otherwise opens a menu
// of the same choices.
export function useCircleAtPointer(): boolean {
  const isOffered = useTried('circleMenu')
  const { rightClick } = useSettings()
  return isOffered && rightClick === 'circle'
}

export function useCircle(): boolean {
  const isOffered = useTried('circleMenu')
  const { circle } = useSettings()
  return isOffered && circle === 'on'
}
