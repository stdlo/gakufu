// Where the fingering panel stands: at which side, and whether over the music
// or beside it. It is chosen on the panel, and kept for each kind of screen.

import { useCallback, useSyncExternalStore } from 'react'
import { isHandheld } from './pointer.ts'
import { chooseSetting, getSettings, useSettings } from './settings.ts'
import { getSource, useSource } from './source.ts'

export type Side = 'left' | 'bottom' | 'right'
export type Lies = 'over' | 'beside'

export type Dock = {
  side: Side
  // Clear, it stands on the bare desk beside the page and covers no music, so
  // there is nothing to choose between over it and beside it.
  lies: Lies | 'clear'
  // A phone has the panel at the bottom alone.
  canMove: boolean
  // How many octaves of keys are as wide as the panel is.
  octaves: number
}

const PHONE = window.matchMedia('(max-width: 800px), (max-height: 500px)')
const UPRIGHT = window.matchMedia('(orientation: portrait)')
// The desk is then as wide on either side of a whole sheet, which is 1100
// pixels, as the panel is with the gap round it.
const WIDE_DESK = window.matchMedia('(min-width: 1860px)')

const SIDE_OCTAVES = 2
const UPRIGHT_OCTAVES = 3
const WIDE_OCTAVES = 4

function useMatches(query: MediaQueryList): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => query.matches)
}

// On a phone or a tablet the page is as wide as the screen, and the original
// pages beside a score leave it no desk.
function hasBareDesk(isWide: boolean, hasPagesBeside: boolean): boolean {
  return isWide && !isHandheld() && !hasPagesBeside
}

// Whether the panel can open and cover no music.
export function opensClear(): boolean {
  return (
    hasBareDesk(WIDE_DESK.matches, getSource()?.shown === true) &&
    getSettings().widePanel !== 'bottom'
  )
}

export function useDock(): Dock {
  const settings = useSettings()
  const isPhone = useMatches(PHONE)
  const isUpright = useMatches(UPRIGHT)
  const isDeskWide = useMatches(WIDE_DESK)
  const hasDesk = hasBareDesk(isDeskWide, useSource()?.shown === true)
  const octaves = isUpright ? UPRIGHT_OCTAVES : WIDE_OCTAVES
  if (isPhone) {
    return {
      side: 'bottom',
      lies: settings.phonePanelLies,
      canMove: false,
      octaves: isUpright ? SIDE_OCTAVES : octaves,
    }
  }
  const free = hasDesk ? 'right' : 'bottom'
  const wide = settings.widePanel === 'free' ? free : settings.widePanel
  const side = isUpright ? settings.uprightPanel : wide
  const lies = isUpright ? settings.uprightPanelLies : settings.widePanelLies
  return {
    side,
    lies: hasDesk && side !== 'bottom' ? 'clear' : lies,
    canMove: true,
    octaves: side === 'bottom' ? octaves : SIDE_OCTAVES,
  }
}

export function chooseSide(side: Side): void {
  chooseSetting(UPRIGHT.matches ? 'uprightPanel' : 'widePanel', side)
}

export function chooseLies(lies: Lies): void {
  const upright = UPRIGHT.matches ? 'uprightPanelLies' : 'widePanelLies'
  chooseSetting(PHONE.matches ? 'phonePanelLies' : upright, lies)
}
