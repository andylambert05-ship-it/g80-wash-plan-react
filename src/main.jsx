import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import {startWorkerUpdates} from './utils/deviceStatus'

startWorkerUpdates()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Hide the branded boot splash after mount
setTimeout(() => {
  const splash = document.getElementById('boot-splash')
  if (splash) {
    splash.classList.add('hide')
    setTimeout(() => splash.remove(), 450)
  }
}, 350)
