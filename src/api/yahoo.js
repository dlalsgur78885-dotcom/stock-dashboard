// Yahoo Finance 데이터 접근 계층.
// 개발 환경에서는 vite.config.js의 프록시('/yahoo')를 통해 호출된다.

const BASE = '/yahoo'

// ── 전역 요청 게이트 (동시성 제한 + 일시오류 재시도) ──
// 거시 탭은 마운트 시 차트 요청을 한꺼번에 쏟아낸다(스냅샷 25개 + 버핏지수 등).
// Yahoo는 짧은 시간 폭주하면 5xx/429를 던지므로(단독 호출은 정상),
// 모든 chart 요청을 한 큐로 모아 동시 N개로 제한하고 일시 오류는 백오프 재시도한다.
// 실측: 27개 동시 발사 시 7~12개 실패 → 동시성 4 + 재시도 3회면 실패 0.
const YAHOO_MAX_CONCURRENT = 4
let _active = 0
const _waiters = []

function _acquire() {
  if (_active < YAHOO_MAX_CONCURRENT) {
    _active++
    return Promise.resolve()
  }
  return new Promise((resolve) => _waiters.push(resolve))
}
function _release() {
  const next = _waiters.shift()
  if (next) next() // 대기자가 슬롯을 이어받음(_active 유지)
  else _active--
}
const _sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 게이트를 거쳐 Yahoo를 호출한다. 429(과다요청)·5xx(일시 과부하)는 백오프 재시도.
 * 그 외 상태는 그대로 반환해 호출부가 처리하게 한다.
 */
async function yahooFetch(url, retries = 3) {
  await _acquire()
  try {
    for (let attempt = 0; ; attempt++) {
      let res
      try {
        res = await fetch(url)
      } catch (e) {
        // 네트워크 예외도 일시 오류로 보고 재시도
        if (attempt < retries) {
          await _sleep(300 * (attempt + 1) + Math.random() * 200)
          continue
        }
        throw e
      }
      if (res.ok || !(res.status === 429 || res.status >= 500) || attempt >= retries) {
        return res
      }
      await _sleep(300 * (attempt + 1) + Math.random() * 200)
    }
  } finally {
    _release()
  }
}

/**
 * 종목 검색. 한국/미국 종목 모두 반환된다.
 * 한국 종목 심볼은 '005930.KS'(코스피) / '035720.KQ'(코스닥) 형태.
 */
export async function searchSymbols(query) {
  if (!query || !query.trim()) return []
  const url = `${BASE}/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`검색 실패 (${res.status})`)
  const data = await res.json()
  return (data.quotes || [])
    .filter((q) => q.symbol && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF' || q.quoteType === 'INDEX'))
    .map((q) => ({
      symbol: q.symbol,
      name: q.shortname || q.longname || q.symbol,
      exchange: q.exchDisp || q.exchange || '',
      type: q.quoteType,
    }))
}

/**
 * 단일 종목의 현재 시세 + 차트 데이터를 가져온다.
 * chart 엔드포인트는 인증 없이 안정적으로 동작하며 meta에 현재가가 들어있다.
 *
 * 두 가지 모드를 지원한다:
 *  - 상대 기간:  { range: '1mo', interval: '1d' }
 *  - 절대 기간:  { period1, period2, interval }  (period는 UNIX 초)
 *
 * @param {string} symbol  예: 'AAPL', '005930.KS'
 * @param {object} opts    { range?, period1?, period2?, interval }
 *   interval: '1m'|'5m'|'30m'|'1d'|'1wk'|'1mo'(월봉) 등
 */
export async function fetchChart(symbol, opts = {}) {
  const { range, period1, period2, interval = '1d' } = opts
  const query =
    period1 && period2
      ? `period1=${period1}&period2=${period2}&interval=${interval}`
      : `range=${range || '1mo'}&interval=${interval}`
  const url = `${BASE}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`
  const res = await yahooFetch(url)
  if (!res.ok) throw new Error(`시세 조회 실패 (${res.status})`)
  const data = await res.json()
  const result = data?.chart?.result?.[0]
  if (!result) throw new Error('데이터가 없습니다')

  const meta = result.meta
  const timestamps = result.timestamp || []
  const quote = result.indicators?.quote?.[0] || {}
  const closes = quote.close || []
  const opens = quote.open || []
  const highs = quote.high || []
  const lows = quote.low || []
  const volumes = quote.volume || []

  // 라인 차트용 (종가)
  const series = timestamps
    .map((t, i) => ({
      time: t * 1000,
      price: closes[i],
    }))
    .filter((p) => p.price != null)

  // 캔들스틱용 OHLC + 거래량.
  // lightweight-charts는 초 단위 UTC 타임스탬프를 쓴다. gmtoffset를 더해
  // 거래소 현지 시각/거래일이 축에 표시되도록 한다.
  const gmtoffset = meta.gmtoffset || 0
  const ohlc = timestamps
    .map((t, i) => ({
      time: t + gmtoffset,
      open: opens[i],
      high: highs[i],
      low: lows[i],
      close: closes[i],
      volume: volumes[i] ?? 0,
    }))
    .filter(
      (c) =>
        c.open != null && c.high != null && c.low != null && c.close != null
    )

  const price = meta.regularMarketPrice
  const prevClose = meta.chartPreviousClose ?? meta.previousClose
  const change = price != null && prevClose != null ? price - prevClose : null
  const changePct = change != null && prevClose ? (change / prevClose) * 100 : null

  return {
    symbol: meta.symbol,
    currency: meta.currency,
    exchangeName: meta.fullExchangeName || meta.exchangeName,
    price,
    prevClose,
    change,
    changePct,
    marketTime: meta.regularMarketTime ? meta.regularMarketTime * 1000 : null,
    series,
    ohlc,
  }
}

/**
 * 관심종목 여러 개의 시세를 조회 (각각 1일 차트로 현재가 추출).
 * Yahoo 레이트리밋을 피하려고 동시 요청 수를 제한한다.
 * 실패한 종목은 결과에서 제외한다(추정치로 채우지 않음).
 */
export async function fetchQuotes(symbols, concurrency = 6) {
  const out = []
  let cursor = 0
  async function worker() {
    while (cursor < symbols.length) {
      const s = symbols[cursor++]
      try {
        out.push(await fetchChart(s, { range: '1d', interval: '5m' }))
      } catch {
        // 실패 종목은 건너뜀
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, symbols.length) }, worker))
  return out
}

/** 통화 기호 포맷 */
export function formatPrice(value, currency) {
  if (value == null) return '-'
  const symbolMap = { USD: '$', KRW: '₩', EUR: '€', JPY: '¥', GBP: '£' }
  const sym = symbolMap[currency] || ''
  const fractionDigits = currency === 'KRW' || currency === 'JPY' ? 0 : 2
  const num = value.toLocaleString('ko-KR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
  return `${sym}${num}`
}
