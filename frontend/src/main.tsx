import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { FournisseurEtat } from './etat/Magasin.tsx'
import './styles/base.css'

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <FournisseurEtat>
      <App />
    </FournisseurEtat>
  </StrictMode>,
)
