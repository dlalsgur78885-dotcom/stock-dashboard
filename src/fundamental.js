// 기본적 분석 엔진.
// api/fundamentals.js의 정규화 데이터를 받아 카테고리별 지표를 등급화하고,
// 카테고리 점수 → 종합 점수(0~100)와 한 줄 결론을 만든다.
// 임계값은 일반적인 가치/성장 투자 기준을 단순화한 것으로, 참고용이다.

// ---- 포맷터 ----
export const fmtPct = (v) => (v == null ? '-' : `${(v * 100).toFixed(2)}%`) // 분수 → %
export const fmtPp = (v) => (v == null ? '-' : `${v.toFixed(1)}%`) // 이미 % 단위
export const fmtX = (v) => (v == null ? '-' : `${v.toFixed(2)}×`)
export const fmtNum = (v) => (v == null ? '-' : v.toFixed(2))

const CUR = { USD: '$', KRW: '₩', EUR: '€', JPY: '¥', GBP: '£', HKD: 'HK$', CNY: '¥' }
export function compactMoney(v, currency) {
  if (v == null) return '-'
  const sym = CUR[currency] || ''
  const sign = v < 0 ? '-' : ''
  const a = Math.abs(v)
  const units = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]
  for (const [d, s] of units) if (a >= d) return `${sign}${sym}${(a / d).toFixed(2)}${s}`
  return `${sign}${sym}${a.toFixed(0)}`
}

export function fmtMoney(v, currency) {
  if (v == null) return '-'
  const sym = CUR[currency] || ''
  const digits = currency === 'KRW' || currency === 'JPY' ? 0 : 2
  return `${sym}${v.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

// ---- 등급 헬퍼 (good / ok / bad / null) ----
const high = (good, ok) => (v) => v == null ? null : v >= good ? 'good' : v >= ok ? 'ok' : 'bad'
const low = (good, ok) => (v) => v == null ? null : v <= good ? 'good' : v <= ok ? 'ok' : 'bad'
// 음수면 적자/이상치 → bad, 그 외 낮을수록 좋음 (PER·PBR·PEG 등)
const lowPos = (good, ok) => (v) =>
  v == null ? null : v <= 0 ? 'bad' : v < good ? 'good' : v < ok ? 'ok' : 'bad'

/**
 * 카테고리 · 지표 정의.
 * 각 metric: key(데이터 키) / label / fmt / grade(value)->등급 / hint(설명)
 */
export const CATEGORIES = [
  {
    key: 'valuation',
    label: '밸류에이션',
    desc: '주가가 이익·자산 대비 비싼가',
    metrics: [
      { key: 'trailingPE', label: 'PER (TTM)', fmt: fmtX, grade: lowPos(15, 25), hint: '주가 ÷ 주당순이익. 낮을수록 저평가' },
      { key: 'forwardPE', label: '선행 PER', fmt: fmtX, grade: lowPos(15, 25), hint: '예상이익 기준 PER' },
      { key: 'priceToBook', label: 'PBR', fmt: fmtX, grade: lowPos(1.5, 3), hint: '주가 ÷ 주당순자산. 1 미만이면 청산가치 이하' },
      { key: 'pegRatio', label: 'PEG', fmt: fmtNum, grade: lowPos(1, 2), hint: 'PER ÷ 이익성장률. 1 부근이 적정' },
      { key: 'priceToSales', label: 'PSR', fmt: fmtX, grade: lowPos(2, 5), hint: '시가총액 ÷ 매출' },
      { key: 'enterpriseToEbitda', label: 'EV/EBITDA', fmt: fmtX, grade: lowPos(10, 16), hint: '기업가치 ÷ 영업현금이익' },
    ],
  },
  {
    key: 'profitability',
    label: '수익성',
    desc: '얼마나 효율적으로 돈을 버는가',
    metrics: [
      { key: 'roe', label: 'ROE', fmt: fmtPct, grade: high(0.15, 0.08), hint: '자기자본이익률. 15%↑ 우수' },
      { key: 'roa', label: 'ROA', fmt: fmtPct, grade: high(0.07, 0.03), hint: '총자산이익률' },
      { key: 'grossMargins', label: '매출총이익률', fmt: fmtPct, grade: high(0.4, 0.2), hint: '(매출−원가) ÷ 매출' },
      { key: 'operatingMargins', label: '영업이익률', fmt: fmtPct, grade: high(0.15, 0.07), hint: '영업이익 ÷ 매출' },
      { key: 'profitMargins', label: '순이익률', fmt: fmtPct, grade: high(0.1, 0.05), hint: '순이익 ÷ 매출' },
    ],
  },
  {
    key: 'growth',
    label: '성장성',
    desc: '매출·이익이 늘고 있는가',
    metrics: [
      { key: 'revenueGrowth', label: '매출성장(YoY)', fmt: fmtPct, grade: high(0.15, 0.05), hint: '전년 동기 대비 매출 증가율' },
      { key: 'earningsGrowth', label: '이익성장(YoY)', fmt: fmtPct, grade: high(0.15, 0.05), hint: '전년 동기 대비 이익 증가율' },
    ],
  },
  {
    key: 'health',
    label: '재무건전성',
    desc: '빚을 감당할 체력이 있는가',
    metrics: [
      { key: 'debtToEquity', label: '부채비율(D/E)', fmt: fmtPp, grade: low(50, 100), hint: '총부채 ÷ 자기자본. 낮을수록 안전' },
      { key: 'currentRatio', label: '유동비율', fmt: fmtX, grade: high(2, 1), hint: '유동자산 ÷ 유동부채. 1↑ 필요' },
      { key: 'quickRatio', label: '당좌비율', fmt: fmtX, grade: high(1, 0.7), hint: '재고 제외 단기 지급능력' },
    ],
  },
  {
    key: 'dividend',
    label: '배당',
    desc: '주주에게 얼마나 돌려주는가',
    metrics: [
      {
        key: 'dividendYield',
        label: '배당수익률',
        fmt: fmtPct,
        grade: (v) => (v == null || v === 0 ? null : v >= 0.03 ? 'good' : v >= 0.01 ? 'ok' : 'bad'),
        hint: '연 배당금 ÷ 주가',
      },
      { key: 'payoutRatio', label: '배당성향', fmt: fmtPct, grade: lowPos(0.6, 0.9), hint: '배당 ÷ 순이익. 너무 높으면 지속 곤란' },
    ],
  },
]

const POINTS = { good: 100, ok: 60, bad: 20 }

/**
 * 정규화 데이터 f -> { cats, overall, verdict, coverage }
 * 결측 지표는 점수 계산에서 제외한다.
 */
export function analyze(f) {
  const cats = CATEGORIES.map((c) => {
    const rows = c.metrics.map((m) => {
      const value = f[m.key]
      const grade = m.grade(value)
      return { key: m.key, label: m.label, hint: m.hint, value, grade, display: m.fmt(value) }
    })
    const graded = rows.filter((r) => r.grade)
    const score = graded.length
      ? Math.round(graded.reduce((s, r) => s + POINTS[r.grade], 0) / graded.length)
      : null
    return { key: c.key, label: c.label, desc: c.desc, rows, score, coverage: graded.length }
  })

  const scored = cats.filter((c) => c.score != null)
  const overall = scored.length
    ? Math.round(scored.reduce((s, c) => s + c.score, 0) / scored.length)
    : null

  return { cats, overall, verdict: verdictOf(overall), coverage: scored.length }
}

function verdictOf(s) {
  if (s == null) return { label: '데이터 부족', tone: 'na' }
  if (s >= 75) return { label: '우수', tone: 'good' }
  if (s >= 55) return { label: '양호', tone: 'ok' }
  if (s >= 40) return { label: '보통', tone: 'mid' }
  return { label: '주의', tone: 'bad' }
}

// 애널리스트 투자의견 한글 라벨
export const RECO_LABEL = {
  strong_buy: '적극 매수',
  buy: '매수',
  outperform: '시장수익률 상회',
  hold: '보유',
  underperform: '시장수익률 하회',
  sell: '매도',
  strong_sell: '적극 매도',
  none: '의견 없음',
}

export function recoTone(key) {
  if (['strong_buy', 'buy', 'outperform'].includes(key)) return 'good'
  if (key === 'hold') return 'mid'
  if (['sell', 'strong_sell', 'underperform'].includes(key)) return 'bad'
  return 'na'
}
