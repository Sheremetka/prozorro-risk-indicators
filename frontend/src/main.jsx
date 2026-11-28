import React, { createContext, useContext, useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { api } from './api.js'
import Overview from './pages/Overview.jsx'
import Tenders from './pages/Tenders.jsx'
import Tender from './pages/Tender.jsx'
import './styles.css'

const MetaContext = createContext(null)
export const useMeta = () => useContext(MetaContext)

const scopeLabel = (regions) => {
  if (!regions?.length) return 'Київська область'
  if (regions.length === 1) return regions[0].name
  return regions.map((r) => r.name.replace(' область', '')).join(' і ') + ' області'
}

function App() {
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    api.meta()
      .then((m) => setMeta({ ...m, scored: m.indicators.filter((i) => i.weight > 0) }))
      .catch((e) => setError(e.message))
  }, [])

  return (
    <MetaContext.Provider value={meta}>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">
              <span /><span /><span /><span />
            </span>
            Ризики закупівель
          </NavLink>
          <span className="brand-scope">{scopeLabel(meta?.regions)}, 2024–2025</span>
          <nav>
            <NavLink to="/" end>Огляд</NavLink>
            <NavLink to="/tenders">Тендери</NavLink>
          </nav>
        </div>
      </header>
      <main className="page">
        {error && (
          <p className="notice notice-error">
            Не вдалося з'єднатися з сервером: {error}. Перевірте, що запущено <code>docker compose up -d</code>.
          </p>
        )}
        {!meta && !error && <p className="muted">Завантаження…</p>}
        {meta && (
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/tenders" element={<Tenders />} />
            <Route path="/tenders/:id" element={<Tender />} />
            <Route path="*" element={<p className="notice">Такої сторінки немає.</p>} />
          </Routes>
        )}
      </main>
    </MetaContext.Provider>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
