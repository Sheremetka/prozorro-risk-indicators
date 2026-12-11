import React, { createContext, useContext, useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import { api } from './api.js'
import Overview from './pages/Overview.jsx'
import Tenders from './pages/Tenders.jsx'
import Tender from './pages/Tender.jsx'
import Buyers from './pages/Buyers.jsx'
import Regions from './pages/Regions.jsx'
import Experiment from './pages/Experiment.jsx'
import Method from './pages/Method.jsx'
import './styles.css'

const MetaContext = createContext(null)
export const useMeta = () => useContext(MetaContext)

const readTheme = () => {
  try { return localStorage.getItem('theme') || 'dark' } catch { return 'dark' }
}

function Sidebar({ theme, setTheme }) {
  return (
    <aside className="side">
      <Link to="/" className="brand">
        <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
        Ризики закупівель
      </Link>
      <div className="side-sec">Аналітика</div>
      <nav className="side-nav">
        <NavLink to="/" end>Огляд</NavLink>
        <NavLink to="/tenders">Закупівлі</NavLink>
        <NavLink to="/buyers">Замовники</NavLink>
        <NavLink to="/regions">Порівняння регіонів</NavLink>
      </nav>
      <div className="side-sec">Дослідження</div>
      <nav className="side-nav">
        <NavLink to="/experiment">Експеримент</NavLink>
        <NavLink to="/method">Методика індикаторів</NavLink>
      </nav>
      <div className="side-bottom">
        <div className="side-sec">Налаштування</div>
        <button type="button" className="toggle" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          aria-pressed={theme === 'light'}>
          <span>Світла тема</span><span className={`switch ${theme === 'light' ? 'on' : ''}`} />
        </button>
        <div className="source"><b>UA</b><div>Дані Prozorro<small>Київська і Львівська обл.</small></div></div>
      </div>
    </aside>
  )
}

function App() {
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('theme', theme) } catch { /* без збереження */ }
  }, [theme])

  useEffect(() => {
    api.meta()
      .then((m) => setMeta({ ...m, scored: m.indicators.filter((i) => i.weight > 0) }))
      .catch((e) => setError(e.message))
  }, [])

  return (
    <MetaContext.Provider value={meta}>
      <div className="app">
        <Sidebar theme={theme} setTheme={setTheme} />
        <main className="main">
          {error && (
            <p className="notice error">
              Не вдалося з'єднатися з сервером: {error}. Перевірте, що запущено <code>docker compose up -d</code>.
            </p>
          )}
          {!meta && !error && <p className="muted">Завантаження…</p>}
          {meta && (
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/tenders" element={<Tenders />} />
              <Route path="/tenders/:id" element={<Tender />} />
              <Route path="/buyers" element={<Buyers />} />
              <Route path="/regions" element={<Regions />} />
              <Route path="/experiment" element={<Experiment />} />
              <Route path="/method" element={<Method />} />
              <Route path="*" element={<p className="notice">Такої сторінки немає.</p>} />
            </Routes>
          )}
        </main>
      </div>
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
