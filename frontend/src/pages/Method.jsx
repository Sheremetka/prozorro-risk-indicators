import { useMeta } from '../main.jsx'

export default function Method() {
  const meta = useMeta()
  const inds = [...meta.indicators].sort((a, b) => b.weight - a.weight)
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Методика індикаторів</h1>
          <p>Оцінка ризику = 100 · Σ(вага · спрацювання) / Σ(ваг застосовних індикаторів). Рівні: високий — топ-10% регіону, середній — наступні 20%.</p>
        </div>
      </div>
      <div className="grid">
        {inds.map((i) => (
          <div className="card span-4" key={i.code}>
            <div className="card-head">
              <div><h3>{i.name}</h3><p>{i.source}</p></div>
              <span className={`tag ${i.weight > 0 ? 'tag-r' : 'tag-n'}`} style={{ marginLeft: 'auto' }}>вага {String(i.weight).replace('.', ',')}</span>
            </div>
            <p style={{ lineHeight: 1.5 }}>{i.description}</p>
            <p className="small muted" style={{ marginTop: 10 }}>
              Рівень перевірки: {i.level === 'lot' ? 'лот' : i.level === 'contract' ? 'договір' : i.level || 'закупівля'} · код {i.code}
            </p>
          </div>
        ))}
      </div>
    </>
  )
}
