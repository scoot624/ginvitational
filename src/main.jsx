import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import QuickMatchApp from './features/quick/QuickMatchApp.jsx'
import { isQuickMatchSearch } from './lib/quickLinks.js'
import { loadCurrentMatch } from './lib/quickStore.js'

// A phone that was in a Quick Match when the app closed, timed out or reloaded goes straight back to it. Only a plain
// opening of the app is redirected (not a scorecard's "?code=" link), and leaving a match on purpose forgets it.
if (window.location.pathname === '/' && !window.location.search) {
  const current = loadCurrentMatch()
  if (current) window.history.replaceState({}, '', `/?qm=${current}`)
}

// Quick Match (an everyday match, "/?quick" or "/?qm=<id>") is its own page: it never loads the tournament's data.
const Root = isQuickMatchSearch(window.location.search) ? QuickMatchApp : App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
