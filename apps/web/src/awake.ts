// Keeping the screen on while music is read from it: a player's hands are
// on the instrument, and a screen nobody touches dims and locks.

// Asks the browser to keep the screen on, and gives what ends that. The
// browser lets go of the screen whenever the page is hidden, so it is asked
// again each time the page is back in sight. A browser without the Screen
// Wake Lock API, or a page not served over HTTPS, leaves the screen to the
// device's own setting.
export function keepAwake(): () => void {
  if (!('wakeLock' in navigator)) return () => undefined
  let lock: WakeLockSentinel | undefined
  let isOver = false

  async function ask() {
    try {
      const held = await navigator.wakeLock.request('screen')
      if (isOver || document.visibilityState !== 'visible') await held.release()
      else lock = held
    } catch {
      // The browser may refuse, as on a low battery: the screen then
      // sleeps as the device has it.
    }
  }

  function letGo() {
    void lock?.release()
    lock = undefined
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') void ask()
    else letGo()
  }

  document.addEventListener('visibilitychange', onVisibility)
  if (document.visibilityState === 'visible') void ask()
  return () => {
    isOver = true
    document.removeEventListener('visibilitychange', onVisibility)
    letGo()
  }
}
