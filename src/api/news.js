// 뉴스 데이터 계층.
// Yahoo Finance search 엔드포인트가 키 없이 뉴스를 제공한다(개발 프록시 '/yahoo' 경유).
// 비로그인 사용자도 그대로 실제 뉴스를 본다.

const BASE = '/yahoo'

function pickThumb(thumbnail) {
  const res = thumbnail?.resolutions
  if (!Array.isArray(res) || res.length === 0) return null
  // 카드용으로 140x140 우선, 없으면 첫 번째
  return (res.find((r) => r.tag === '140x140') || res[0]).url || null
}

/**
 * 검색어로 뉴스를 가져온다.
 * @param {string} query  티커(예: 'AAPL') 또는 일반 검색어(예: 'stock market')
 * @param {number} count  기사 수
 */
export async function fetchNews(query, count = 15) {
  if (!query) return []
  const url = `${BASE}/v1/finance/search?q=${encodeURIComponent(
    query
  )}&newsCount=${count}&quotesCount=0&enableFuzzyQuery=false`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`뉴스 조회 실패 (${res.status})`)
  const data = await res.json()
  return (data.news || [])
    .filter((n) => n.title && n.link)
    .map((n) => ({
      id: n.uuid || n.link,
      title: n.title,
      publisher: n.publisher || '',
      link: n.link,
      time: n.providerPublishTime ? n.providerPublishTime * 1000 : null,
      thumbnail: pickThumb(n.thumbnail),
      tickers: (n.relatedTickers || []).slice(0, 5),
    }))
}

/** 종목 뉴스 */
export function fetchSymbolNews(symbol, count = 15) {
  return fetchNews(symbol, count)
}

/** 시장 전반 뉴스(비로그인 일반 정보) */
export function fetchMarketNews(count = 18) {
  return fetchNews('stock market', count)
}
