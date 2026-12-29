import { loadFonts } from '@gakufu/render'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Failure } from './Failure.tsx'
import { closeOnPressOutside } from './leaving.ts'
import { UpdateNotice, watchForUpdates } from './UpdateNotice.tsx'
import './styles.css'
import './bars.css'
import './score.css'
import './piano.css'
import './popovers.css'
import './library.css'
import './print.css'
import './phone.css'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
// Notation is measured with the music font, so nothing draws before it.
await loadFonts()
// A browser offers a service worker only on HTTPS or localhost; without
// one the app still runs, it just needs its server to open.
if (import.meta.env.PROD && 'serviceWorker' in navigator) watchForUpdates()

closeOnPressOutside()

createRoot(root).render(
  <StrictMode>
    <Failure>
      <App />
    </Failure>
    <UpdateNotice />
  </StrictMode>,
)
