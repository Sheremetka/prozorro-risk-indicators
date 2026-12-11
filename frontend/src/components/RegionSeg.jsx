import { useSearchParams } from 'react-router-dom'
import { useMeta } from '../main.jsx'

export const shortRegion = (r) => r.replace(' область', 'а').replace('ськаа', 'ська')

export function useRegion() {
  const [sp, setSp] = useSearchParams()
  const region = sp.get('region') || ''
  const setRegion = (r) => {
    const next = new URLSearchParams(sp)
    if (r) next.set('region', r)
    else next.delete('region')
    next.delete('page')
    setSp(next)
  }
  return [region, setRegion]
}

export default function RegionSeg() {
  const meta = useMeta()
  const [region, setRegion] = useRegion()
  if (!meta?.regions || meta.regions.length < 2) return null
  return (
    <div className="seg" role="group" aria-label="Регіон">
      <button type="button" className={region ? '' : 'on'} onClick={() => setRegion('')}>Обидві</button>
      {meta.regions.map((r) => (
        <button key={r.name} type="button" className={region === r.name ? 'on' : ''} onClick={() => setRegion(r.name)}>
          {r.name.replace(' область', '')}
        </button>
      ))}
    </div>
  )
}
