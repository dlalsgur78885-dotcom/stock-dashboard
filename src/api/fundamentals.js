// 기본적 분석용 데이터 접근 계층.
// Yahoo quoteSummary를 호출해(개발 프록시가 crumb를 주입한다, vite.config.js 참고)
// 흩어진 모듈들을 분석에 쓰기 좋은 평평한 객체로 정규화한다.

const BASE = '/yahoo'

const MODULES = [
  'price',
  'summaryDetail',
  'defaultKeyStatistics',
  'financialData',
  'assetProfile',
  'earningsTrend',
].join(',')

// Yahoo는 수치를 { raw, fmt } 형태로 준다. raw(숫자)만 뽑는다.
const num = (o) => (o && typeof o.raw === 'number' && Number.isFinite(o.raw) ? o.raw : null)
const pick = (...candidates) => {
  for (const c of candidates) if (c != null) return c
  return null
}

/**
 * 단일 종목의 기본적 분석 데이터를 가져온다.
 * @param {string} symbol  예: 'AAPL', '005930.KS'
 */
export async function fetchFundamentals(symbol) {
  const url = `${BASE}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${MODULES}`
  const res = await fetch(url)
  const data = await res.json().catch(() => null)
  const r = data?.quoteSummary?.result?.[0]
  if (!r) {
    const err = data?.quoteSummary?.error || data?.finance?.error || data?.error
    throw new Error(
      err?.description || err || (res.ok ? '재무 데이터가 없습니다' : `재무 조회 실패 (${res.status})`)
    )
  }

  const price = r.price || {}
  const sd = r.summaryDetail || {}
  const ks = r.defaultKeyStatistics || {}
  const fd = r.financialData || {}
  const ap = r.assetProfile || {}

  return {
    symbol,
    name: price.longName || price.shortName || symbol,
    currency: price.currency || fd.financialCurrency || sd.currency,
    exchange: price.exchangeName,
    sector: ap.sector || null,
    industry: ap.industry || null,
    country: ap.country || null,
    website: ap.website || null,
    employees: ap.fullTimeEmployees ?? null,
    summary: ap.longBusinessSummary || null,

    marketCap: pick(num(price.marketCap), num(sd.marketCap)),
    enterpriseValue: num(ks.enterpriseValue),

    // 밸류에이션
    trailingPE: pick(num(sd.trailingPE), num(ks.trailingPE)),
    forwardPE: pick(num(sd.forwardPE), num(ks.forwardPE)),
    priceToBook: num(ks.priceToBook),
    pegRatio: pick(num(ks.pegRatio), num(ks.trailingPegRatio)),
    priceToSales: num(sd.priceToSalesTrailing12Months),
    enterpriseToEbitda: num(ks.enterpriseToEbitda),

    // 수익성
    roe: num(fd.returnOnEquity),
    roa: num(fd.returnOnAssets),
    grossMargins: num(fd.grossMargins),
    operatingMargins: num(fd.operatingMargins),
    profitMargins: pick(num(fd.profitMargins), num(ks.profitMargins)),

    // 성장성
    revenueGrowth: num(fd.revenueGrowth),
    earningsGrowth: pick(num(fd.earningsGrowth), num(ks.earningsQuarterlyGrowth)),

    // 재무건전성
    debtToEquity: num(fd.debtToEquity), // 이미 % 단위 (예: 50.2 = 50.2%)
    currentRatio: num(fd.currentRatio),
    quickRatio: num(fd.quickRatio),
    totalCash: num(fd.totalCash),
    totalDebt: num(fd.totalDebt),
    freeCashflow: num(fd.freeCashflow),
    operatingCashflow: num(fd.operatingCashflow),

    // 배당
    dividendYield: pick(num(sd.dividendYield), num(sd.trailingAnnualDividendYield)),
    dividendRate: num(sd.dividendRate),
    payoutRatio: num(sd.payoutRatio),

    // 주당 지표
    trailingEps: num(ks.trailingEps),
    forwardEps: num(ks.forwardEps),
    bookValue: num(ks.bookValue),
    beta: pick(num(sd.beta), num(ks.beta)),
    fiftyTwoWeekHigh: num(sd.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: num(sd.fiftyTwoWeekLow),

    // 애널리스트
    currentPrice: pick(num(fd.currentPrice), num(price.regularMarketPrice)),
    targetMeanPrice: num(fd.targetMeanPrice),
    targetHighPrice: num(fd.targetHighPrice),
    targetLowPrice: num(fd.targetLowPrice),
    recommendationKey: fd.recommendationKey || null,
    recommendationMean: num(fd.recommendationMean),
    numberOfAnalystOpinions: num(fd.numberOfAnalystOpinions),
  }
}
