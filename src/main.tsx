import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { droughtDashboardDataSource } from './data/droughtDataSource'

void droughtDashboardDataSource.load().catch((error: unknown) => {
  console.error('Preloading drought dashboard data failed:', error)
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
