import { loadFonts } from '@gakufu/render'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Failure } from './Failure.tsx'
import { closeOnPressOutside } from './leaving.ts'
import { LookNotice } from './LookNotice.tsx'
import { startPlace } from './place.ts'
import { dressed } from './settings.ts'
import { UpdateNotice, watchForUpdates } from './UpdateNotice.tsx'
import './styles.css'
import './bars.css'
import './score.css'
import './piano.css'
import './popovers.css'
import './options.css'
import './library.css'
import './print.css'
import './phone.css'
import './narrow.css'
import './forced.css'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
// Notation is measured with the music font, so nothing draws before it,
// nor before the look has its colours. Without any look's stylesheet the
// app still works, in the browser's own colours.
await Promise.all([loadFonts(), dressed])
// A browser offers a service worker only on HTTPS or localhost; without
// one the app still runs, it just needs its server to open.
if (import.meta.env.PROD && 'serviceWorker' in navigator) watchForUpdates()

closeOnPressOutside()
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
