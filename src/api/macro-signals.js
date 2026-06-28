// 거시 "판단형" 신호 지표 데이터 계층.
// - FRED(세인트루이스 연준, /fred-api 프록시, 공식 JSON API): 금리차·Sahm·하이일드·실업률·금리·CPI·GDP
// - Yahoo(^DWCF, Dow Jones US Total Market 풀캡): 버핏지수의 시가총액
// - alternative.me(/altme): 암호화폐 공포·탐욕지수
// 값이 없으면 추정치로 채우지 않고 status:'error'로 보존한다(기존 Macro 철학과 동일).

import { fetchChart } from './yahoo'

// FRED 공식 API(JSON). 키는 dev 프록시(/fred-api)가 서버단에서 주입한다.
// 키 없는 CSV graph 엔드포인트(/fred)는 Akamai 봇 방어에 막히는 사례가 있어 공식 API로 전환했다.
const FRED_API = '/fred-api/series/observations'

// ── 미국 전체 시가총액 대용 지수 (버핏지수 분자) ──
// 기존 ^FTW5000(Wilshire 5000 풀캡)이 Yahoo에서 갱신 중단됐다:
//   일봉은 2026-06-18 이후 결측, meta.regularMarketPrice는 2026-03-03에 고정.
//   (FRED Wilshire 시리즈 WILL5000* 도 폐기되어 400을 반환)
// 살아있는 후신 ^DWCF(Dow Jones US Total Stock Market 풀캡)로 교체한다.
// 두 지수는 정의가 같아 2026년 겹치는 구간에서 비율이 일정했다(DWCF/FTW=0.9894, σ=0.0007).
// 보조 버핏지수(Method B) 회귀계수가 구 Wilshire 스케일로 적합돼 있어,
// DWCF를 그 스케일로 환산(×MKTCAP_TO_FTW)해 임계값·z-score 정합성을 유지한다.
const MKTCAP_SYMBOL = '^DWCF'
const MKTCAP_TO_FTW = 1.0107 // = 1 / 0.9894 (DWCF → 구 Wilshire 풀캡 스케일)

// 시총 현재값(구 Wilshire 풀캡 스케일, ≈10억$ 단위)과 기준일. 실패 시 null.
async function fetchMktCapNow() {
  const d = await fetchChart(MKTCAP_SYMBOL, { range: '5d', interval: '1d' }).catch(() => null)
  if (!d || !Number.isFinite(d.price)) return null
  return { value: d.price * MKTCAP_TO_FTW, asOf: d.marketTime ? iso(new Date(d.marketTime)) : null }
}
// 시총 일별 시계열(차트용). [{time, price}] — price는 구 Wilshire 스케일로 환산.
async function fetchMktCapSeries(period1, period2) {
  const s = await fetchChart(MKTCAP_SYMBOL, { period1, period2, interval: '1d' }).then((d) => d.series).catch(() => [])
  return s.map((p) => (p.price == null ? p : { ...p, price: p.price * MKTCAP_TO_FTW }))
}

// ── 날짜 헬퍼 (YYYY-MM-DD) ──
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function daysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return iso(d)
}
function monthsAgo(n) {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return iso(d)
}
function yearsAgo(n) {
  const d = new Date()
  d.setFullYear(d.getFullYear() - n)
  return iso(d)
}

// FRED 공식 API observations → [{date, value}] (오름차순, 결측 '.' 제외)
export async function fredSeries(id, cosd) {
  const url = `${FRED_API}?series_id=${encodeURIComponent(id)}&file_type=json${cosd ? `&observation_start=${cosd}` : ''}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`FRED ${id} ${res.status}`)
  const j = await res.json()
  const obs = j && j.observations
  if (!Array.isArray(obs)) throw new Error(`FRED ${id} ${j && j.error_message ? j.error_message : '응답 형식 오류'}`)
  const out = []
  for (const o of obs) {
    const v = parseFloat(o.value) // 결측은 '.' → NaN
    if (Number.isFinite(v)) out.push({ date: o.date, value: v })
  }
  return out
}

// 최신값 { value, asOf }
async function fredLatest(id, cosd) {
  const s = await fredSeries(id, cosd)
  const p = s[s.length - 1]
  return p ? { value: p.value, asOf: p.date } : null
}

// 전년 동기 대비 변화율(%) — periodsPerYear: 월=12, 분기=4
async function fredYoY(id, cosd, periodsPerYear) {
  const s = await fredSeries(id, cosd)
  if (s.length < periodsPerYear + 1) return null
  const cur = s[s.length - 1]
  const prev = s[s.length - 1 - periodsPerYear]
  if (!prev || !prev.value) return null
  return { value: (cur.value / prev.value - 1) * 100, asOf: cur.date, extra: { raw: cur.value } }
}

// 버핏지수 = 미국 시가총액 ÷ GDP × 100
// 시가총액은 Yahoo ^DWCF(전체시장 풀캡, ≈ 10억$ 단위)으로, GDP는 FRED로.
async function fetchBuffett() {
  const [wil, gdp] = await Promise.all([
    fetchMktCapNow(),
    fredLatest('GDP', monthsAgo(9)),
  ])
  if (!wil || !gdp || !gdp.value) return null
  // 기준일은 매일 갱신되는 시총 날짜로. 분모 GDP는 분기 시차라 extra.gdpAsOf로 함께 표기.
  return { value: (wil.value / gdp.value) * 100, asOf: wil.asOf, extra: { gdpAsOf: gdp.asOf } }
}

// ── 보조 버핏지수 (방법 B · 펀더멘털 조정) ──
// 원시 버핏지수는 저금리·고마진 시대에 구조적으로 우상향해 150 고정임계값이 노후화됐다.
// 그래서 "적정 버핏 = 실질금리·기업이익점유율로 설명되는 수준"을 회귀로 추정하고,
// 실제 버핏지수가 그 적정선에서 얼마나 벗어났는지(괴리, %p)와 z-score로 과열을 본다.
// 계수: 대시보드와 동일한 Wilshire/GDP 정의로 1989-01~2026-01 OLS 재적합(R²=0.41).
//   적정 = a + b·실질10Y + c·이익점유율,  실질10Y = 10Y − 직전 10년 평균 CPI(YoY)
// 검증: 닷컴2000 z=2.1·2021 z=1.7·현재 z≈2.4 모두 경고, 2007(밸류버블 아님) z<0 무신호.
const METHOD_B = { a: 12.9636, b: 1.9729, c: 10.6643, gapMean: 0, gapStd: 29.9985 }

// CPI 시계열 → 직전 최대 120개월 YoY 평균(기대인플레 대용)
function trailingAvgCpiYoY(cpiSeries) {
  const yoy = []
  for (let i = 12; i < cpiSeries.length; i++) {
    const prev = cpiSeries[i - 12]
    if (prev && prev.value) yoy.push((cpiSeries[i].value / prev.value - 1) * 100)
  }
  if (!yoy.length) return null
  const last = yoy.slice(-120)
  return last.reduce((s, v) => s + v, 0) / last.length
}

// 버핏지수·실질금리·이익점유율 → 적정/괴리/z
function methodB(buffett, real10y, profitShare) {
  const fair = METHOD_B.a + METHOD_B.b * real10y + METHOD_B.c * profitShare
  const gap = buffett - fair
  const z = (gap - METHOD_B.gapMean) / METHOD_B.gapStd
  return { fair, gap, z }
}

// 보조 버핏지수 라이브 산출: 괴리(%p)를 대표값으로, extra에 적정·z·구성요소 보존
async function fetchBuffettAdj() {
  const [wil, gdp, cp, gs10, cpiSeries] = await Promise.all([
    fetchMktCapNow(),
    fredLatest('GDP', monthsAgo(9)),
    fredLatest('CP', monthsAgo(9)),
    fredLatest('GS10', monthsAgo(3)),
    fredSeries('CPIAUCSL', yearsAgo(13)).catch(() => []),
  ])
  if (!wil || !gdp?.value || !cp?.value || !gs10?.value || !cpiSeries.length) return null
  const expInfl = trailingAvgCpiYoY(cpiSeries)
  if (expInfl == null) return null
  const buffett = (wil.value / gdp.value) * 100
  const profitShare = (cp.value / gdp.value) * 100
  const real10y = gs10.value - expInfl
  const { fair, gap, z } = methodB(buffett, real10y, profitShare)
  return {
    value: gap, asOf: wil.asOf, // 매일 갱신되는 시총 날짜(분모 GDP 분기일은 extra.gdpAsOf)
    extra: { buffett, fair, z, real10y, profitShare, gdpAsOf: gdp.asOf },
  }
}

// ── calm-break 감시 (밸류 극단 + 신용/경기 국면 결합) ──
// research/buffett-method-b 결론: 현재는 "밸류는 극단인데 경기·신용은 아직 잠잠한(calm)"
// 후기 버블(1999末·2021末과 동일 자리). 과거엔 calm이 깨지는 순간 직후가 본격 하락이었다.
// → 보조버핏 z가 거품권(≥1.5)인 상태에서 트리거 하나라도 깨지면 경보.
//   채널 1·경기/신용: 금리차 음전(yc2≤0) · 하이일드 4.5%↑ · Sahm 0.5↑
//   채널 2·인플레→연준 긴축: CPI YoY 3.5%↑ '이면서 재가속(직전 3개월 대비 상승)'
//     ← 2021→2022를 실제로 터뜨린 채널. 경기지표가 calm이어도 이게 먼저 켜질 수 있다.
//     (고점 후 하락 중인 고인플레 오경보 방지를 위해 '상승 추세'를 함께 요구)
const CALM = { yc2: 0, hy: 4.5, sahm: 0.5, cpi: 3.5 }
const HOT_Z = 1.5

// fetchMarketSignals 결과(out)에서 이미 받은 값들을 재사용해 국면을 파생 산출
function computeCalmWatch(out) {
  const z = out.buffettAdj?.status === 'ok' ? out.buffettAdj.extra?.z : null
  const yc2 = out.yc2?.status === 'ok' ? out.yc2.value : null
  const hy = out.hy?.status === 'ok' ? out.hy.value : null
  const sahm = out.sahm?.status === 'ok' ? out.sahm.value : null
  const cpi = out.cpi?.status === 'ok' ? out.cpi.value : null
  const cpiRising = out.cpi?.extra?.rising === true
  if (z == null) return { status: 'error' }

  const hot = z >= HOT_Z
  // 4개 트리거를 구조화(라벨·현재값·임계·깨짐·결측). UI 칩과 calm 판정 양쪽에서 쓴다.
  const triggers = [
    { key: 'yc', label: '금리차 역전', thr: '10Y−2Y ≤ 0',
      value: yc2 != null ? `${yc2 >= 0 ? '+' : ''}${yc2.toFixed(2)}%p` : '—',
      broken: yc2 != null && yc2 <= CALM.yc2, known: yc2 != null },
    { key: 'hy', label: '하이일드', thr: `≥ ${CALM.hy}%`,
      value: hy != null ? `${hy.toFixed(2)}%` : '—',
      broken: hy != null && hy >= CALM.hy, known: hy != null },
    { key: 'sahm', label: 'Sahm', thr: `≥ ${CALM.sahm}`,
      value: sahm != null ? sahm.toFixed(2) : '—',
      broken: sahm != null && sahm >= CALM.sahm, known: sahm != null },
    { key: 'cpi', label: '인플레 재가속', thr: `≥ ${CALM.cpi}% & ↑`,
      value: cpi != null ? `${cpi.toFixed(1)}%${cpiRising ? ' ↑' : ''}` : '—',
      broken: cpi != null && cpi >= CALM.cpi && cpiRising, known: cpi != null },
  ]
  const broken = triggers.filter((t) => t.broken).map((t) => t.label)
  const known = triggers.filter((t) => t.known).length
  return {
    status: 'ok',
    value: broken.length,
    asOf: out.buffettAdj.asOf,
    extra: { z, hot, broken, known, triggers, yc2, hy, sahm, cpi, cpiRising },
  }
}

// CPI YoY + 재가속 여부(직전 3개월 대비 상승). calm-break의 '인플레→연준 긴축' 채널 입력.
async function fetchCpiTrend() {
  const s = await fredSeries('CPIAUCSL', monthsAgo(18))
  if (s.length < 16) return null
  const yoyAt = (i) => (s[i].value / s[i - 12].value - 1) * 100
  const last = s.length - 1
  const yoy = yoyAt(last)
  const yoyPrev = last - 3 >= 12 ? yoyAt(last - 3) : null
  return { value: yoy, asOf: s[last].date, extra: { yoyPrev, rising: yoyPrev != null && yoy > yoyPrev, raw: s[last].value } }
}

// 공포·탐욕지수 (암호화폐)
async function fetchFearGreed() {
  const res = await fetch('/altme/fng/?limit=1')
  if (!res.ok) throw new Error('FNG ' + res.status)
  const j = await res.json()
  const d = j?.data?.[0]
  if (!d) return null
  return { value: Number(d.value), asOf: iso(new Date(Number(d.timestamp) * 1000)), extra: { label: d.value_classification } }
}

// 신호등 판정: ok(🟢) / warn(🟡) / danger(🔴)
const lv = (level, text) => ({ level, text })

export const SIGNAL_DEFS = {
  yc2: {
    label: '장단기 금리차 10Y−2Y', desc: '수익률곡선 · 음수(역전)면 침체 경고',
    fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%p`,
    status: (v) => (v < 0 ? lv('danger', '역전 · 침체 경고') : v < 0.3 ? lv('warn', '평탄 · 주의') : lv('ok', '정상')),
  },
  yc3m: {
    label: '장단기 금리차 10Y−3M', desc: '연준이 가장 신뢰하는 침체 선행',
    fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%p`,
    status: (v) => (v < 0 ? lv('danger', '역전 · 침체 경고') : v < 0.3 ? lv('warn', '평탄 · 주의') : lv('ok', '정상')),
  },
  sahm: {
    label: 'Sahm Rule', desc: '실업률 기반 · 0.5 이상이면 침체 진입',
    fmt: (v) => v.toFixed(2),
    status: (v) => (v >= 0.5 ? lv('danger', '침체 신호') : v >= 0.35 ? lv('warn', '주의') : lv('ok', '정상')),
  },
  hy: {
    label: '하이일드 스프레드', desc: '신용 리스크 · 급등 시 위험',
    fmt: (v) => `${v.toFixed(2)}%`,
    status: (v) => (v >= 7 ? lv('danger', '신용 경색') : v >= 4.5 ? lv('warn', '상승 · 주의') : lv('ok', '안정')),
  },
  buffett: {
    label: '버핏지수', desc: '시가총액÷GDP · 100%↑ 고평가, 150%↑ 거품권',
    fmt: (v) => `${v.toFixed(0)}%`,
    status: (v) => (v >= 150 ? lv('danger', '거품권') : v >= 100 ? lv('warn', '고평가') : lv('ok', '적정')),
  },
  buffettAdj: {
    label: '보조 버핏지수 (이익·금리조정)',
    desc: '금리·이익으로 설명되는 적정선 대비 괴리 · 150 고정임계값의 노후화 보완',
    fmt: (v, x) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%p${x?.fair != null ? ` · 적정 ${x.fair.toFixed(0)}%` : ''}${x?.z != null ? ` · z${x.z >= 0 ? '+' : ''}${x.z.toFixed(1)}` : ''}`,
    // 괴리의 z-score 기준: z≥1.5 거품권(≈+45%p), z≥0.75 고평가(≈+22%p)
    status: (v, x) => {
      const z = x?.z != null ? x.z : (v - METHOD_B.gapMean) / METHOD_B.gapStd
      return z >= 1.5 ? lv('danger', '거품권') : z >= 0.75 ? lv('warn', '고평가') : lv('ok', '적정')
    },
  },
  calmWatch: {
    label: 'calm-break 감시 (밸류+경기·신용·인플레)',
    desc: '밸류 극단(z≥1.5)+경기·신용·인플레 잠잠=후기 버블 · 금리차역전/HY/Sahm/인플레재가속 중 하나라도 깨지면 하락 국면 신호',
    fmt: (v, x) => {
      if (x?.hot === false) return `밸류 정상권 · z${x.z >= 0 ? '+' : ''}${x.z?.toFixed(1)}`
      if (!x) return '—'
      const base = `z${x.z >= 0 ? '+' : ''}${x.z.toFixed(1)} · 트리거 ${v}/${x.known}`
      return v > 0 ? `${base} · ${x.broken.join(', ')}` : `${base} (calm 유지)`
    },
    // 밸류가 거품권일 때만 의미. calm 유지=주의(🟡), 트리거 1개↑ 깨짐=위험(🔴).
    status: (v, x) => {
      if (!x || x.hot === false) return lv('ok', '밸류 정상권')
      return v > 0
        ? lv('danger', `calm 붕괴 · 하락 국면 신호`)
        : lv('warn', '후기 버블 · calm 유지')
    },
  },
  feargreed: {
    label: '공포·탐욕지수 (암호화폐)', desc: '0 극단공포 ~ 100 극단탐욕 · 역발상 참고',
    fmt: (v, x) => `${v}${x?.label ? ` · ${x.label}` : ''}`,
    status: (v) => (v >= 75 ? lv('danger', '탐욕 · 과열') : v <= 25 ? lv('warn', '공포') : lv('ok', '중립')),
  },
  unrate: {
    label: '실업률', desc: '미국 실업률', fmt: (v) => `${v.toFixed(1)}%`, status: null,
  },
  fedfunds: {
    label: '기준금리', desc: '미국 정책금리(연방기금)', fmt: (v) => `${v.toFixed(2)}%`, status: null,
  },
  gs10: {
    label: '미국채 10년물 금리', desc: '10년 만기 국채 수익률(일별)', fmt: (v) => `${v.toFixed(2)}%`, status: null,
  },
  gs3: {
    label: '미국채 3년물 금리', desc: '3년 만기 국채 수익률(일별)', fmt: (v) => `${v.toFixed(2)}%`, status: null,
  },
  cpi: {
    label: 'CPI 인플레이션 (YoY)', desc: '전년동월 대비 소비자물가 · ↑면 직전 3개월보다 재가속',
    fmt: (v, x) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%${x?.rising ? ' ↑' : ''}`,
    status: (v) => (v >= 4 ? lv('danger', '높음') : v >= 3 ? lv('warn', '목표 상회') : lv('ok', '안정')),
  },
  gdp: {
    label: 'GDP 성장률 (YoY·명목)', desc: '전년동기 대비 명목 GDP',
    fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
    status: (v) => (v < 0 ? lv('danger', '역성장') : v < 3 ? lv('warn', '둔화') : lv('ok', '성장')),
  },
}

export const SIGNAL_GROUPS = [
  { key: 'recession', title: '경기침체 신호', signals: ['yc2', 'yc3m', 'sahm', 'hy'] },
  { key: 'valuation', title: '밸류에이션', signals: ['buffett', 'buffettAdj'] },
  { key: 'regime', title: '국면 경보', signals: ['calmWatch'] },
  { key: 'sentiment', title: '시장 심리', signals: ['feargreed'] },
  { key: 'economy', title: '경제 지표', signals: ['unrate', 'fedfunds', 'gs10', 'gs3', 'cpi', 'gdp'] },
]

const TASKS = {
  yc2: () => fredLatest('T10Y2Y', daysAgo(30)),
  yc3m: () => fredLatest('T10Y3M', daysAgo(30)),
  sahm: () => fredLatest('SAHMREALTIME', monthsAgo(6)),
  hy: () => fredLatest('BAMLH0A0HYM2', daysAgo(30)),
  buffett: () => fetchBuffett(),
  buffettAdj: () => fetchBuffettAdj(),
  feargreed: () => fetchFearGreed(),
  unrate: () => fredLatest('UNRATE', monthsAgo(4)),
  fedfunds: () => fredLatest('FEDFUNDS', monthsAgo(4)),
  gs10: () => fredLatest('DGS10', daysAgo(30)),
  gs3: () => fredLatest('DGS3', daysAgo(30)),
  cpi: () => fetchCpiTrend(),
  gdp: () => fredYoY('GDP', monthsAgo(18), 4),
}

// ── 차트(과거 시계열) 지원 ──
// 카드 클릭 시 모달에서 그릴 히스토리 소스 정의.
// recharts는 색을 SVG 속성으로 적용하므로 CSS 변수(var())가 아닌 실제 hex를 써야 한다.
const RED = '#eb5757'
const YEL = '#e0b341'
export const SIGNAL_CHART = {
  yc2: { kind: 'fred', id: 'T10Y2Y', unit: '%p', cosd: () => yearsAgo(15), refs: [{ y: 0, label: '역전선', color: RED }] },
  yc3m: { kind: 'fred', id: 'T10Y3M', unit: '%p', cosd: () => yearsAgo(15), refs: [{ y: 0, label: '역전선', color: RED }] },
  sahm: { kind: 'fred', id: 'SAHMREALTIME', unit: '', cosd: () => yearsAgo(15), refs: [{ y: 0.5, label: '침체 0.5', color: RED }] },
  hy: { kind: 'fred', id: 'BAMLH0A0HYM2', unit: '%', cosd: () => yearsAgo(15), refs: [{ y: 7, label: '경색 7%', color: RED }, { y: 4.5, label: '주의 4.5%', color: YEL }] },
  unrate: { kind: 'fred', id: 'UNRATE', unit: '%', cosd: () => yearsAgo(15) },
  fedfunds: { kind: 'fred', id: 'FEDFUNDS', unit: '%', cosd: () => yearsAgo(20) },
  gs10: { kind: 'fred', id: 'DGS10', unit: '%', cosd: () => yearsAgo(15) },
  gs3: { kind: 'fred', id: 'DGS3', unit: '%', cosd: () => yearsAgo(15) },
  cpi: { kind: 'fred', id: 'CPIAUCSL', unit: '%', cosd: () => yearsAgo(16), yoy: 12, refs: [{ y: 3, label: '목표 3%', color: YEL }] },
  gdp: { kind: 'fred', id: 'GDP', unit: '%', cosd: () => yearsAgo(16), yoy: 4, refs: [{ y: 0, label: '0%', color: RED }] },
  feargreed: { kind: 'fng', unit: '', refs: [{ y: 75, label: '탐욕 75', color: RED }, { y: 25, label: '공포 25', color: YEL }] },
  // 파생 지표(시총÷GDP) — 분자 Wilshire(Yahoo)·분모 GDP(FRED)를 조합해 시계열 생성
  buffett: { kind: 'buffett', unit: '%', refs: [{ y: 150, label: '거품권 150%', color: RED }, { y: 100, label: '고평가 100%', color: YEL }] },
  // 보조 버핏지수: 적정선 대비 괴리(%p). 기준선은 z-score 임계값을 %p로 환산.
  buffettAdj: { kind: 'buffettAdj', unit: '%p', refs: [
    { y: METHOD_B.gapMean + 1.5 * METHOD_B.gapStd, label: '거품권 z+1.5', color: RED },
    { y: METHOD_B.gapMean + 0.75 * METHOD_B.gapStd, label: '고평가 z+0.75', color: YEL },
    { y: METHOD_B.gapMean, label: '적정선', color: '#6b7280' },
  ] },
}

// 버핏지수 과거 시계열 = 전체시장 풀캡 월말값 ÷ 직전 분기 GDP × 100
// 절대기간(period1/period2=현재)으로 일봉을 받아 월말값으로 리샘플해 현재 월까지 채운다.
async function buffettHistory() {
  const nowSec = Math.floor(Date.now() / 1000)
  const p1 = nowSec - 30 * 365 * 86400 // 약 30년치
  const [daily, gdp] = await Promise.all([
    fetchMktCapSeries(p1, nowSec),
    fredSeries('GDP', yearsAgo(30)).catch(() => []),
  ])
  if (!daily.length || !gdp.length) return null

  // 일별 종가 → 월별 마지막값으로 리샘플
  const monthly = []
  let curKey = null
  for (const p of daily) {
    if (p.price == null) continue
    const d = new Date(p.time) // ms
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (key !== curKey) {
      monthly.push({ date: `${key}-01`, value: p.price })
      curKey = key
    } else {
      monthly[monthly.length - 1].value = p.price // 같은 달이면 더 최근 종가로 갱신
    }
  }

  // 직전 분기 GDP로 나눠 버핏지수 산출
  const points = []
  let gi = 0
  for (const m of monthly) {
    while (gi + 1 < gdp.length && gdp[gi + 1].date <= m.date) gi++
    const g = gdp[gi]
    if (!g || !g.value || g.date > m.date) continue
    points.push({ date: m.date, value: (m.value / g.value) * 100 })
  }
  return points
}

// 날짜(YYYY-MM-DD)에 대해 "그 날짜 이하의 가장 최근 값"을 매칭하는 헬퍼 생성
// (오름차순 시계열 + 오름차순 조회 가정 → 내부 포인터로 O(n) 누적)
function asOfGetter(quarterly) {
  let gi = 0
  return (date) => {
    while (gi + 1 < quarterly.length && quarterly[gi + 1].date <= date) gi++
    const g = quarterly[gi]
    return g && g.date <= date ? g.value : null
  }
}

// 보조 버핏지수(괴리 %p) 과거 시계열 — 일별.
// 분자(Wilshire)는 일별 종가를 그대로 쓰고, 분모·금리·인플레(GDP/CP/GS10/CPI)는
// 그 날짜 이하의 최신 거시값을 매칭한다(거시지표는 월·분기 단위라 step 형태로 반영).
// 각 일자: 버핏=Wilshire/GDP, 이익점유율=CP/GDP, 실질10Y=GS10−직전120개월 CPI(YoY)평균
// → 적정 = a+b·실질10Y+c·이익점유율, 괴리 = 버핏 − 적정
async function buffettAdjHistory() {
  const nowSec = Math.floor(Date.now() / 1000)
  const p1 = nowSec - 30 * 365 * 86400
  const [daily, gdp, cp, gs10, cpi] = await Promise.all([
    fetchMktCapSeries(p1, nowSec),
    fredSeries('GDP', yearsAgo(31)).catch(() => []),
    fredSeries('CP', yearsAgo(31)).catch(() => []),
    fredSeries('GS10', yearsAgo(31)).catch(() => []),
    fredSeries('CPIAUCSL', yearsAgo(43)).catch(() => []), // 차트 시작점의 직전 10년 평균용 여유분
  ])
  if (!daily.length || !gdp.length || !cp.length || !gs10.length || !cpi.length) return null

  const gdpAt = asOfGetter(gdp)
  const cpAt = asOfGetter(cp)
  const gs10At = asOfGetter(gs10)

  // CPI YoY(월) → 각 월의 직전 ≤120개월 평균(기대인플레 대용)을 월별 시계열로 미리 계산.
  // 일별 조회 때마다 전체를 훑지 않도록 asOfGetter(step 매칭)로 감싼다.
  const cpiYoY = []
  for (let i = 12; i < cpi.length; i++) {
    const prev = cpi[i - 12]
    if (prev && prev.value) cpiYoY.push({ date: cpi[i].date, value: (cpi[i].value / prev.value - 1) * 100 })
  }
  const expInflSeries = []
  for (let i = 35; i < cpiYoY.length; i++) { // 최소 36개월 누적 후부터
    const last = cpiYoY.slice(Math.max(0, i - 119), i + 1)
    expInflSeries.push({ date: cpiYoY[i].date, value: last.reduce((s, p) => s + p.value, 0) / last.length })
  }
  const expInflAt = asOfGetter(expInflSeries)

  // 일별 Wilshire 종가를 그대로 사용(날짜 오름차순 → asOfGetter 포인터 단조 증가)
  const points = []
  for (const p of daily) {
    if (p.price == null) continue
    const date = iso(new Date(p.time))
    const g = gdpAt(date), c = cpAt(date), y = gs10At(date), ei = expInflAt(date)
    if (!g || !c || y == null || ei == null) continue
    const buffett = (p.price / g) * 100
    const profitShare = (c / g) * 100
    const real10y = y - ei
    const { gap } = methodB(buffett, real10y, profitShare)
    points.push({ date, value: gap })
  }
  return points
}

// 전년 대비 변화율 시계열로 변환
function toYoY(series, per) {
  const out = []
  for (let i = per; i < series.length; i++) {
    const prev = series[i - per]
    if (prev && prev.value) out.push({ date: series[i].date, value: (series[i].value / prev.value - 1) * 100 })
  }
  return out
}

/**
 * 신호 지표의 과거 시계열을 가져온다(차트용).
 * @returns {{points:[{date,value}], unit:string, refs:Array}|null} 차트 미지원이면 null
 */
export async function fetchSignalHistory(id) {
  const c = SIGNAL_CHART[id]
  if (!c || c.kind === 'none') return null

  if (c.kind === 'fred') {
    let s = await fredSeries(c.id, c.cosd ? c.cosd() : undefined)
    if (c.yoy) s = toYoY(s, c.yoy)
    return { points: s, unit: c.unit, refs: c.refs || [] }
  }

  if (c.kind === 'fng') {
    const res = await fetch('/altme/fng/?limit=365')
    if (!res.ok) throw new Error('FNG ' + res.status)
    const j = await res.json()
    const points = (j?.data || [])
      .map((d) => ({ date: iso(new Date(Number(d.timestamp) * 1000)), value: Number(d.value) }))
      .reverse()
    return { points, unit: c.unit, refs: c.refs || [] }
  }

  if (c.kind === 'buffett') {
    const points = await buffettHistory()
    if (!points || points.length === 0) return null
    return { points, unit: c.unit, refs: c.refs || [] }
  }

  if (c.kind === 'buffettAdj') {
    const points = await buffettAdjHistory()
    if (!points || points.length === 0) return null
    return { points, unit: c.unit, refs: c.refs || [] }
  }

  return null
}

/**
 * 모든 신호 지표를 병렬 조회.
 * @returns {Object} key -> { status:'ok', value, asOf, extra } | { status:'error' }
 */
export async function fetchMarketSignals() {
  const keys = Object.keys(TASKS)
  const results = await Promise.allSettled(keys.map((k) => TASKS[k]()))
  const out = {}
  keys.forEach((k, i) => {
    const r = results[i]
    out[k] = r.status === 'fulfilled' && r.value != null
      ? { status: 'ok', value: r.value.value, asOf: r.value.asOf, extra: r.value.extra || null }
      : { status: 'error' }
  })
  // 파생 신호: 이미 받은 yc2·hy·sahm·buffettAdj(z)를 결합한 calm-break 감시
  out.calmWatch = computeCalmWatch(out)
  return out
}
