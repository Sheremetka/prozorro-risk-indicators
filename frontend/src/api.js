async function get(path, params) {
  const qs = new URLSearchParams()
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, x))
    else qs.append(k, v)
  })
  const url = qs.toString() ? `${path}?${qs}` : path
  const res = await fetch(url)
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail : `Сервер відповів ${res.status}`)
  }
  return res.json()
}

export const api = {
  meta: () => get('/api/meta'),
  overview: (params) => get('/api/overview', params),
  tenders: (params) => get('/api/tenders', params),
  tender: (id) => get(`/api/tenders/${encodeURIComponent(id)}`),
  buyers: (params) => get('/api/buyers', params),
  experiment: () => get('/api/experiment'),
}
