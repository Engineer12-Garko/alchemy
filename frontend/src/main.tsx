import { createRoot } from 'react-dom/client'
import './tokens.css'
import './index.css'
import App from './App'
import './readability.css'
import { applyTheme, getStoredTheme } from './theme'

applyTheme(getStoredTheme())

const container = document.getElementById('root') as HTMLElement
createRoot(container).render(<App />)
