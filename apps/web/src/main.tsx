import { loadFonts } from '@gakufu/render'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
// Notation is measured with the music font, so nothing draws before it.
await loadFonts()
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
