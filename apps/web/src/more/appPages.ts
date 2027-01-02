// The pages that the app itself has in the sheet at the top right, by their names,
// with what each is found by and the way there from the sheet's first page.

import type { Findable } from '../finding.ts'

export const GAKUFU = 'Gakufu'
export const LOOK = 'Look'

export const APP_PAGES: (Findable & { way: string[] })[] = [
  {
    title: GAKUFU,
    words:
      'options settings how light dark theme sync syncing devices what’s new ' +
      'changes build version source licences',
    way: [GAKUFU],
  },
  {
    title: LOOK,
    words:
      'options settings colour color paper label riso vellum glass material ' +
      'dark score music size zoom bigger smaller measure numbers small 8 key ' +
      'hints arrows keys right click circle side',
    way: [GAKUFU, LOOK],
  },
]
