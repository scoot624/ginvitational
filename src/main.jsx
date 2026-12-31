import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import QuickMatchApp from './features/quick/QuickMatchApp.jsx'
import { flushQuickScores } from './features/quick/sendQuickScores.js'
import { isQuickMatchSearch } from './lib/quickLinks.js'
import { loadCurrentMatch } from './lib/quickStore.js'
import { supabase } from './lib/supabase.js'
import { reportVisit } from './lib/usage.js'

// A phone that was in a Quick Match when the app closed, timed out or reloaded goes straight back to it. Only a plain
// opening of the app is redirected (not a scorecard's "?code=" link), and leaving a match on purpose forgets it.
if (window.location.pathname === '/' && !window.location.search) {
  const current = loadCurrentMatch()
  if (current) window.history.replaceState({}, '', `/?qm=${current}`)
}

// Quick Match (an everyday match, "/?quick" or "/?qm=<id>") is its own page: it never loads the tournament's data.
const isQuick = isQuickMatchSearch(window.location.search)
const Root = isQuick ? QuickMatchApp : App

// A Quick Match score tapped just before leaving for the tournament side still goes up.
if (!isQuick) {
  flushQuickScores()
  window.addEventListener('online', flushQuickScores)
}

// Counts this phone once a day for Admin > App Use (also when the app was left open overnight). Not while developing.
if (import.meta.env.PROD) {
  const countVisit = () =>
    reportVisit(isQuick ? 'quick' : 'tournament', async (phone, area) => {
      const { error } = await supabase.rpc('app_usage_log', { p_phone: phone, p_area: area })
      return !error
    })
  countVisit()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') countVisit()
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
