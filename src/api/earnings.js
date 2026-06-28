// 실적(어닝) 데이터 계층.
// Yahoo quoteSummary의 earnings/earningsHistory/calendarEvents/earningsTrend 모듈 사용.
// crumb 미들웨어 경유(vite.config.js). API 키 불필요.

const BASE = '/yahoo'
const MODULES = ['price', 'earnings', 'earningsHistory', 'calendarEvents', 'earningsTrend'].join(',')

const num = (o) => (o && typeof o.raw === 'number' && Number.isFinite(o.raw) ? o.raw : null)

const PERIOD_LABELS = {
  '0q': '이번 분기',
  '+1q': '다음 분기',
  '0y': '올해',
  '+1y': '내년',
}

/**
 * 실적 데이터를 가져온다.
 * @param {string} symbol
 */
export async function fetchEarnings(symbol) {
  const url = `${BASE}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${MODULES}`
  const res = await fetch(url)
  const data = await res.json().catch(() => null)
  const r = data?.quoteSummary?.result?.[0]
  if (!r) {
    const err = data?.quoteSummary?.error || data?.finance?.error || data?.error
    throw new Error(err?.description || err || '실적 데이터가 없습니다')
  }

  const price = r.price || {}
  const earnings = r.earnings || {}
  const ec = earnings.earningsChart || {}
  const fc = earnings.financialsChart || {}
  const ce = r.calendarEvents?.earnings || {}

  // 다음 실적 발표 (날짜가 2개면 범위)
  const nextDates = (ce.earningsDate || []).map((d) => num(d)).filter((v) => v != null)

  // 지난 분기 서프라이즈
  const history = (r.earningsHistory?.history || []).map((h) => {
    const actual = num(h.epsActual)
    const estimate = num(h.epsEstimate)
    return {
      quarter: h.quarter?.fmt || '',
      actual,
      estimate,
      surprisePct: num(h.surprisePercent),
      beat: actual != null && estimate != null ? actual >= estimate : null,
    }
  })

  // 분기 actual vs estimate (차트용)
  const quarterly = (ec.quarterly || []).map((q) => ({
    label: q.date,
    actual: num(q.actual),
    estimate: num(q.estimate),
  }))

  // 연간 매출/이익
  const yearly = (fc.yearly || []).map((y) => ({
    label: String(y.date),
    revenue: num(y.revenue),
    earnings: num(y.earnings),
  }))

  // 선행 추정치(성장률)
  const trend = (r.earningsTrend?.trend || [])
    .filter((t) => PERIOD_LABELS[t.period])
    .map((t) => ({
      period: t.period,
      label: PERIOD_LABELS[t.period],
      growth: num(t.growth),
      epsAvg: num(t.earningsEstimate?.avg),
      epsYearAgo: num(t.earningsEstimate?.yearAgoEps),
      revAvg: num(t.revenueEstimate?.avg),
    }))

  return {
    symbol,
    name: price.longName || price.shortName || symbol,
    currency: price.currency,
    nextDates,
    nextEpsEstimate: num(ce.earningsAverage),
    nextEpsLow: num(ce.earningsLow),
    nextEpsHigh: num(ce.earningsHigh),
    nextRevenueEstimate: num(ce.revenueAverage),
    currentQuarterEstimate: num(ec.currentQuarterEstimate),
    currentQuarterLabel:
      ec.currentQuarterEstimateDate && ec.currentQuarterEstimateYear
        ? `${ec.currentQuarterEstimateDate} ${ec.currentQuarterEstimateYear}`
        : '',
    history,
    quarterly,
    yearly,
    trend,
  }
}
