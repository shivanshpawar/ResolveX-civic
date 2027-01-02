import React from 'react'
import ReactDOM from 'react-dom/client'
import { shouldHydrate } from './config/hydration.js'
import App from './App.jsx'
import './index.css'

const root = document.getElementById('root')
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

if (shouldHydrate(root, window.location.pathname)) ReactDOM.hydrateRoot(root, app)
else ReactDOM.createRoot(root).render(app)
