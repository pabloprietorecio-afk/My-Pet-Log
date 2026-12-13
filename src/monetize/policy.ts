const minute = 60_000
const key = 'mimuko-interstitial-v1'

export function bannerRoute(path: string) {
  return /^\/pet\/[^/]+\/(historial|graficas|consejos|gastos|mas)$/.test(path)
}

export function detailRoute(path: string) {
  return /^\/pet\/[^/]+\/(graficas|consejos)$/.test(path)
}

export function returnsToMore(from: string, to: string) {
  return detailRoute(from) && to === from.slice(0, from.lastIndexOf('/')) + '/mas'
}

// Store only timestamps. If persistence fails, skip full-screen ads.
export function allowedNow(now: number, storage: Pick<Storage, 'getItem' | 'setItem'>, reserve = false) {
  try {
    const raw = storage.getItem(key)
    if (!raw) {
      storage.setItem(key, JSON.stringify({ first: now, times: [] }))
      return false
    }
    const { first, times } = JSON.parse(raw)
    if (!Number.isFinite(first) || now - first < 1440 * minute || !Array.isArray(times)) return false
    const recent = times.filter((t) => now - t < 1440 * minute)
    if (recent.length >= 3 || recent.some((t) => now - t < 15 * minute)) return false
    if (reserve) storage.setItem(key, JSON.stringify({ first, times: [...recent, now] }))
    return true
  } catch {
    return false
  }
}
