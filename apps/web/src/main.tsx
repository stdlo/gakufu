import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { keepAppKeys } from './appKeys.ts'
import { cutUnderSheer } from './cutUnder.ts'
import { Failure } from './Failure.tsx'
import { keepOffKeyboard } from './keyboardRoom.ts'
import { closeOnPressOutside } from './leaving.ts'
import { LookNotice } from './LookNotice.tsx'
import { keepLinksIn } from './ownLinks.ts'
import { keepOwnMenu } from './ownMenu.ts'
import { keepPageSize } from './pageSize.ts'
import { startPlace } from './place.ts'
import { followPointer } from './pointer.ts'
import { dressed } from './settings.ts'
import { UpdateNotice } from './UpdateNotice.tsx'
import { watchForUpdates } from './updates.ts'
import './styles.css'
import './motion.css'
import './bars.css'
import './song/songBars.css'
import './score.css'
import './compare.css'
import './piano/piano.css'
import './popovers.css'
import './options.css'
import './appOptions.css'
import './library.css'
import './print.css'
import './phone.css'
import './narrow.css'
import './touch.css'
import './edges.css'
import './titleBar.css'
import './forced.css'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
// Nothing draws before the look has its colours. Without any look's
// stylesheet the app still works, in the browser's own colours.
await dressed
// A browser offers a service worker only on HTTPS or localhost; without
// one the app still runs, it just needs its server to open.
if (import.meta.env.PROD && 'serviceWorker' in navigator) watchForUpdates()

closeOnPressOutside()
cutUnderSheer()
followPointer()
keepOffKeyboard()
keepLinksIn()
keepOwnMenu()
keepAppKeys()
keepPageSize()
startPlace()

createRoot(root).render(
  <StrictMode>
    <Failure>
      <App />
    </Failure>
    <UpdateNotice />
    <LookNotice />
  </StrictMode>,
)
