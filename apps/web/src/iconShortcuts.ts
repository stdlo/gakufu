import { useEffect } from 'react'

// What the shortcuts on the installed app's icon open in the library, by the
// address the manifest gives each. Those of the tools have the tools' own.
const OPENED_BY = new Map([
  ['#/new', 'new-score'],
  ['#/import', 'import'],
])

// Opens what the address asks for, once: it is then the library's own, so that
// a page loaded again or gone back to opens nothing.
function openAsked(): void {
  const popover = OPENED_BY.get(location.hash)
  if (!popover) return
  history.replaceState(history.state, '', '#/')
  document.getElementById(popover)?.showPopover()
}

export function useIconShortcuts(): void {
  useEffect(() => {
    openAsked()
    window.addEventListener('hashchange', openAsked)
    return () => window.removeEventListener('hashchange', openAsked)
  }, [])
}
