import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import QuickMatchApp from './features/quick/QuickMatchApp.jsx'
import { isQuickMatchSearch } from './lib/quickLinks.js'

// Quick Match (an everyday match, "/?quick" or "/?qm=<id>") is its own page: it never loads the tournament's data.
const Root = isQuickMatchSearch(window.location.search) ? QuickMatchApp : App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
