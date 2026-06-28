// 옵션 체인 데이터 계층.
// Yahoo /v7/finance/options 는 crumb가 필요하다 → 개발 프록시 미들웨어가 주입(vite.config.js).
// API 키 불필요.

const BASE = '/yahoo'

/**
 * 옵션 체인을 가져온다.
 * @param {string} symbol  미국 주식·ETF 티커 (예: 'AAPL','SPY')
 * @param {number} [date]  만기 UNIX(초). 없으면 가장 가까운 만기를 반환.
 */
export async function fetchOptionChain(symbol, date) {
  const q = date ? `?date=${date}` : ''
  const url = `${BASE}/v7/finance/options/${encodeURIComponent(symbol)}${q}`
  const res = await fetch(url)
  const data = await res.json().catch(() => null)
  const r = data?.optionChain?.result?.[0]
  if (!r) {
    const err = data?.optionChain?.error || data?.finance?.error || data?.error
    throw new Error(err?.description || err || '옵션 데이터가 없습니다')
  }
  const opt = r.options?.[0] || {}
  return {
    symbol: r.underlyingSymbol || symbol,
    price: r.quote?.regularMarketPrice ?? null,
    currency: r.quote?.currency || 'USD',
    expirationDates: r.expirationDates || [],
    expiration: opt.expirationDate ?? date ?? r.expirationDates?.[0] ?? null,
    calls: opt.calls || [],
    puts: opt.puts || [],
  }
}

/** 만기별 묶음. 각 strike에 call/put을 합쳐 정렬한다(센터 행사가 레이아웃용). */
export function mergeByStrike(calls, puts) {
  const map = new Map()
  for (const c of calls) {
    if (!map.has(c.strike)) map.set(c.strike, { strike: c.strike })
    map.get(c.strike).call = c
  }
  for (const p of puts) {
    if (!map.has(p.strike)) map.set(p.strike, { strike: p.strike })
    map.get(p.strike).put = p
  }
  return [...map.values()].sort((a, b) => a.strike - b.strike)
}
