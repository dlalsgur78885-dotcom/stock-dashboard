// ETF 구성 데이터 계층.
// Yahoo quoteSummary(topHoldings/fundProfile)를 사용 → crumb 미들웨어 경유. API 키 불필요.

const BASE = '/yahoo'
const MODULES = ['quoteType', 'price', 'topHoldings', 'fundProfile', 'defaultKeyStatistics', 'summaryDetail'].join(',')

const num = (o) => (o && typeof o.raw === 'number' && Number.isFinite(o.raw) ? o.raw : null)

// Yahoo 섹터 키 → 한글
export const SECTOR_LABELS = {
  technology: '기술',
  financial_services: '금융',
  healthcare: '헬스케어',
  consumer_cyclical: '경기소비재',
  consumer_defensive: '필수소비재',
  communication_services: '커뮤니케이션',
  industrials: '산업재',
  energy: '에너지',
  utilities: '유틸리티',
  basic_materials: '소재',
  realestate: '부동산',
}

/**
 * ETF 프로필을 가져온다. 일반 주식이면 isEtf:false 로 반환(추정치로 채우지 않음).
 */
export async function fetchEtfProfile(symbol) {
  const url = `${BASE}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${MODULES}`
  const res = await fetch(url)
  const data = await res.json().catch(() => null)
  const r = data?.quoteSummary?.result?.[0]
  if (!r) {
    const err = data?.quoteSummary?.error || data?.finance?.error || data?.error
    throw new Error(err?.description || err || 'ETF 데이터가 없습니다')
  }

  const quoteType = r.quoteType?.quoteType || null
  const isEtf = quoteType === 'ETF' || quoteType === 'MUTUALFUND' || !!r.topHoldings
  const price = r.price || {}
  const th = r.topHoldings || {}
  const fp = r.fundProfile || {}

  if (!isEtf) {
    return { isEtf: false, quoteType, name: price.longName || price.shortName || symbol }
  }

  const holdings = (th.holdings || []).map((h) => ({
    symbol: h.symbol,
    name: h.holdingName,
    percent: num(h.holdingPercent),
  }))

  // sectorWeightings: [{ technology: {raw,fmt} }, ...]
  const sectors = (th.sectorWeightings || [])
    .map((row) => {
      const key = Object.keys(row)[0]
      return { key, label: SECTOR_LABELS[key] || key, percent: num(row[key]) }
    })
    .filter((s) => s.percent != null && s.percent > 0)
    .sort((a, b) => b.percent - a.percent)

  const allocation = [
    { key: 'stock', label: '주식', percent: num(th.stockPosition) },
    { key: 'bond', label: '채권', percent: num(th.bondPosition) },
    { key: 'cash', label: '현금', percent: num(th.cashPosition) },
    { key: 'preferred', label: '우선주', percent: num(th.preferredPosition) },
    { key: 'convertible', label: '전환사채', percent: num(th.convertiblePosition) },
    { key: 'other', label: '기타', percent: num(th.otherPosition) },
  ].filter((a) => a.percent != null && a.percent > 0)

  const expenseRatio =
    num(fp.feesExpensesInvestment?.annualReportExpenseRatio) ??
    num(r.defaultKeyStatistics?.annualReportExpenseRatio)

  return {
    isEtf: true,
    quoteType,
    symbol,
    name: price.longName || price.shortName || symbol,
    currency: price.currency,
    family: fp.family || null,
    category: fp.categoryName || null,
    legalType: fp.legalType || null,
    expenseRatio,
    marketCap: num(price.marketCap),
    yield: num(r.summaryDetail?.yield),
    holdings,
    sectors,
    allocation,
    // 보유 상위 비중 합(= 집중도 참고)
    topConcentration: holdings.reduce((s, h) => s + (h.percent || 0), 0),
  }
}
