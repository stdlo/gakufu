// What the trial app puts into Gakufu's page, at the start of the document.
// It tells the app whether the page came whole. Else the page alone is left as
// it is: nothing more runs until the app's bars are on. With them, the page's
// own are hidden by the style below, the app is told what is on the screen, and
// a press on one of the app's bars presses the page's own button, found by the
// name a screen reader says. What is not found is told to the app, which writes
// it in its log, and nothing else happens.
(() => {
  const STYLE = `
    /* What the app's bars cover, in place of what the screen's edges do. */
    :root[data-trial='bars'] {
      --inset-top: var(--trial-top, env(safe-area-inset-top, 0px));
      --inset-bottom: var(--trial-bottom, env(safe-area-inset-bottom, 0px));
    }

    /* The page's own bars keep their places, so that what one opens still
       comes from there, and are not seen or touched. */
    :root[data-trial='bars']
      :is(.editor > .bar.top[data-bare], .by-thumb, .library > .top-line),
    :root[data-trial-choosing] .circle-layer {
      visibility: hidden;
    }

    /* The library's search is typed in the page, and the app's bars have no
       Undo and Redo, so these stay in sight. */
    :root[data-trial='bars'] .library > .top-line > .search,
    :root[data-trial='bars'] .bar.top > [aria-label='Undo and redo'] {
      visibility: visible;
    }

    /* The library's list has the whole screen, where the page ends it under
       its own row at the top. Its first row is as far under the app's bar as
       it is under that row, and what is scrolled goes under the bar. Where the
       page no longer has the row that is hidden above, this changes nothing. */
    :root[data-trial='bars'] .library > .top-line ~ .scroll-box {
      box-sizing: border-box;
      height: 100%;
      padding-top: var(--inset-top);
      scroll-padding-top: var(--inset-top);
    }

    /* A score starts as far under the bar as it does under the page's own round
       buttons, with no room kept for those, and no paper is drawn over the
       music that is under the bar. The page's rule names its bar, and wins
       over one that does not. */
    :root[data-trial='bars']
      .editor > .bar.top[data-bare] ~ * .sheet.full .page::before {
      height: calc(var(--inset-top) + 16px - var(--space-24));
    }

    :root[data-trial='bars'] .editor .stage::before {
      display: none;
    }

    /* At the foot the margin of paper is as high as the bar there, on an
       iPad too. */
    :root[data-trial='bars'] .foot-margin {
      display: block;
      height: calc(var(--thumb-foot, var(--space-12)) + 24px);
    }

    /* A window docked at the foot ends at the bar there, as the page's own
       tools at the foot do, and the music over it has no bar to clear. */
    :root[data-trial='bars'][data-trial-docked] .editor > .foot {
      padding-bottom: var(--inset-foot);
    }

    :root[data-trial='bars'][data-trial-docked] .stage {
      --inset-bottom: 0px;
    }
  `

  const SETTINGS = 'gakufu.settings'
  // The settings the app shows, with what the page takes where none is kept.
  const SHOWN = {
    measureNumbers: 'shown',
    octaveMarks: 'shown',
    scoreSize: 'medium',
    theme: 'system',
  }
  // The rows of tools the page has at its foot: while a score is changed, and
  // while it is read and a note of it was touched.
  const KIT = '[role="toolbar"][aria-label="Changing the score"]'
  const TOUCHED = '[role="toolbar"][aria-label="What was touched"]'
  const root = document.documentElement

  function tell(message) {
    window.webkit.messageHandlers.trial.postMessage(message)
  }

  // The name a screen reader says for a button or a link.
  function nameOf(element) {
    return (element.getAttribute('aria-label') ?? element.textContent).trim()
  }

  // The page's own control of that name, or of one of those names.
  function named(names, within = document) {
    const controls = within.querySelectorAll(
      'button, a[href], [role="menuitem"], [role="menuitemcheckbox"]',
    )
    return [...controls].find(
      (control) => names.includes(nameOf(control)) && control.checkVisibility(),
    )
  }

  function kept() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') ?? {}
    } catch {
      return {}
    }
  }

  // What the app's bars are to show: which screen this is, and what its own
  // bars say.
  function screen() {
    const bar = document.querySelector('.editor > .bar.top[data-bare]')
    const isLibrary =
      !document.querySelector('.tools-over') &&
      Boolean(document.querySelector('.library'))
    const back = bar?.querySelector('a[aria-label^="Back to"]')
    const play = document.querySelector(
      '.by-thumb :is([aria-label="Play"], [aria-label="Pause"], [aria-label="Loading"])',
    )
    const chosen = kept()
    return {
      kind: bar ? 'score' : isLibrary ? 'library' : 'other',
      title: bar?.querySelector('h1')?.textContent.trim() ?? '',
      back: back?.textContent.trim() ?? '',
      play: play?.getAttribute('aria-label') ?? '',
      isEditing: Boolean(document.querySelector(KIT)),
      settings: Object.fromEntries(
        Object.entries(SHOWN).map(([key, usual]) => [
          key,
          typeof chosen[key] === 'string' ? chosen[key] : usual,
        ]),
      ),
    }
  }

  const watcher = new MutationObserver(lookSoon)
  let told = ''
  let isWaiting = false
  function look() {
    isWaiting = false
    // The style is told of a window docked at the foot.
    root.toggleAttribute(
      'data-trial-docked',
      Boolean(document.querySelector('.work > [data-at="bottom"]')),
    )
    const now = JSON.stringify(screen())
    if (now === told) return
    told = now
    tell({ screen: now })
  }

  // Many changes of the page are looked at once.
  function lookSoon() {
    if (isWaiting) return
    isWaiting = true
    setTimeout(look, 50)
  }

  function click(names, within) {
    const control = named(names, within)
    if (!control) tell({ missing: names.join(' or ') })
    control?.click()
    return Boolean(control)
  }

  // Resolves with what `find` gives once it gives something, or with nothing
  // after half a second.
  function awaited(find) {
    return new Promise((resolve) => {
      const started = performance.now()
      const again = () => {
        const found = find()
        if (found || performance.now() - started > 500) resolve(found)
        else setTimeout(again, 16)
      }
      again()
    })
  }

  // Resolves with the circle that the page's round button opens, if it does.
  async function openCircle() {
    if (!click(['What to do'])) return undefined
    const circle = await awaited(() => document.querySelector('.circle-layer'))
    if (!circle) tell({ missing: 'the circle of What to do' })
    return circle
  }

  function circleGone() {
    return awaited(() => !document.querySelector('.circle-layer'))
  }

  // Chooses from the circle that the page's round button opens, with the
  // circle not shown. While the score plays, that circle is another, with
  // little but Pause, so for what it has not got the score is paused first.
  // Where there is no such choice then either, as the circle for a note has
  // none of the page's, it is closed again by its middle.
  async function choose(name) {
    root.toggleAttribute('data-trial-choosing', true)
    let circle = await openCircle()
    const pause =
      circle && !named([name], circle) && named(['Pause'], circle)
    if (pause) {
      pause.click()
      await circleGone()
      circle = await openCircle()
    }
    if (circle && !click([name], circle)) {
      circle.querySelector('.circle-middle')?.click()
    }
    await circleGone()
    root.toggleAttribute('data-trial-choosing', false)
  }

  window.gakufuTrial = {
    // Which face is on, and how far the app's bars reach over the page from
    // its top and its foot, in CSS pixels. The page is watched only while the
    // app's bars are on.
    face(name, top, bottom) {
      root.dataset.trial = name
      root.style.setProperty('--trial-top', `${top}px`)
      root.style.setProperty('--trial-bottom', `${bottom}px`)
      watcher.disconnect()
      window.removeEventListener('hashchange', lookSoon)
      if (name !== 'bars') return
      watcher.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['aria-label', 'data-bare'],
      })
      window.addEventListener('hashchange', lookSoon)
      told = ''
      lookSoon()
    },

    // Presses the page's own button of one of these names.
    press(...names) {
      click(names)
    },

    // Goes back, to the library or to the list the score was opened from.
    back() {
      const back = document.querySelector('a[aria-label^="Back to"]')
      if (back) back.click()
      else tell({ missing: 'Back to' })
    },

    choose,

    // Ends changing the score where it is being changed. Else starts it: by
    // Change where a note was touched, and by Edit in the page's circle.
    edit() {
      const kit = document.querySelector(KIT)
      const change = [...document.querySelectorAll(`${TOUCHED} button`)].find(
        (button) => nameOf(button).startsWith('Change'),
      )
      if (kit) click(['Done'], kit)
      else if (change) change.click()
      else void choose('Edit')
    },

    // Sets one of the page's settings where the page keeps them, and tells
    // the page as another tab of it would.
    set(key, choice) {
      localStorage.setItem(SETTINGS, JSON.stringify({ ...kept(), [key]: choice }))
      window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS }))
      lookSoon()
    },
  }

  // A page whose own script or style did not come stays empty. The app is told
  // once all that the page starts with has come or has failed to.
  let isWhole = true
  window.addEventListener(
    'error',
    ({ target }) => {
      const isOfStart =
        target instanceof Element &&
        target.matches('script, link[rel="stylesheet"]')
      if (isOfStart) isWhole = false
    },
    true,
  )
  document.addEventListener('DOMContentLoaded', () =>
    tell({ page: isWhole ? 'whole' : 'broken' }),
  )

  const style = document.createElement('style')
  style.textContent = STYLE
  root.append(style)
})()
