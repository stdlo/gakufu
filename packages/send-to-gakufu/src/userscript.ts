// Run by a script manager on each page of a tab.

import { showButton } from './onPage.ts'
import { send } from './send.ts'

showButton('Open in Gakufu', () => void send())
