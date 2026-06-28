// 거시적 분석(시장 전반) 데이터 계층.
// 모든 데이터는 Yahoo Finance(API 키 불필요)에서 가져오며,
// 비로그인 사용자도 그대로 실제 데이터를 볼 수 있다.
// 실패한 심볼은 결과에서 버리지 않고 status:'error'로 보존해
// UI가 "데이터 없음"을 명확히 표시할 수 있게 한다(추정치로 채우지 않음).

import { fetchChart } from './yahoo'
import { fredSeries } from './macro-signals'

/**
 * 표시 그룹/심볼 레지스트리.
 * kind: 값 포맷 방식 ('index' | 'rate' | 'fx' | 'price')
 */
export const MACRO_GROUPS = [
  {
    key: 'indices',
    title: '주요 지수',
    items: [
      { symbol: '^GSPC', label: 'S&P 500', kind: 'index' },
      { symbol: '^IXIC', label: '나스닥 종합', kind: 'index' },
      { symbol: '^DJI', label: '다우존스 산업', kind: 'index' },
      { symbol: '^RUT', label: '러셀 2000', kind: 'index' },
      { symbol: '^VIX', label: 'VIX 공포지수 (S&P)', kind: 'index' },
      { symbol: '^VXN', label: 'VXN 공포지수 (나스닥)', kind: 'index' },
      { symbol: '^KS11', label: '코스피', kind: 'index' },
      { symbol: '^KQ11', label: '코스닥', kind: 'index' },
    ],
  },
  {
    key: 'rates',
    title: '미국 국채 금리',
    // Yahoo 금리지수(^IRX 등)는 일봉이 갱신 중단돼(현재가만 주고 시계열은 멈춤) 스파크라인·차트가 끊긴다.
    // → 데이터는 FRED 일별 국채수익률(DGS*)로 받는다. symbol은 차트 모달용 Yahoo 심볼로 유지.
    items: [
      { symbol: '^IRX', label: '13주 (3M)', kind: 'rate', fred: 'DGS3MO' },
      { symbol: '^FVX', label: '5년', kind: 'rate', fred: 'DGS5' },
      { symbol: '^TNX', label: '10년', kind: 'rate', fred: 'DGS10' },
      { symbol: '^TYX', label: '30년', kind: 'rate', fred: 'DGS30' },
    ],
  },
  {
    key: 'fx',
    title: '환율',
    items: [
      { symbol: 'KRW=X', label: '원/달러 (USD·KRW)', kind: 'fx' },
      { symbol: 'DX-Y.NYB', label: '달러 인덱스 (DXY)', kind: 'fx' },
      { symbol: 'EURUSD=X', label: '유로/달러', kind: 'fx' },
      { symbol: 'JPY=X', label: '달러/엔', kind: 'fx' },
      { symbol: 'CNY=X', label: '달러/위안', kind: 'fx' },
    ],
  },
  {
    key: 'commodities',
    title: '원자재',
    items: [
      { symbol: 'CL=F', label: 'WTI 원유', kind: 'price' },
      { symbol: 'BZ=F', label: '브렌트유', kind: 'price' },
      { symbol: 'GC=F', label: '금', kind: 'price' },
      { symbol: 'SI=F', label: '은', kind: 'price' },
      { symbol: 'HG=F', label: '구리', kind: 'price' },
      { symbol: 'NG=F', label: '천연가스', kind: 'price' },
    ],
  },
  {
    key: 'crypto',
    title: '암호화폐',
    items: [
      { symbol: 'BTC-USD', label: '비트코인', kind: 'price' },
      { symbol: 'ETH-USD', label: '이더리움', kind: 'price' },
    ],
  },
]

export const ALL_MACRO_SYMBOLS = MACRO_GROUPS.flatMap((g) => g.items.map((i) => i.symbol))
// 스냅샷 조회 대상(아이템 객체). item.fred가 있으면 FRED, 없으면 Yahoo로 조회된다.
export const ALL_MACRO_ITEMS = MACRO_GROUPS.flatMap((g) => g.items)

// 선물(Futures) — 거의 24시간 거래라 야간·프리마켓 방향 체크에 유용.
// 전일 정산가(settle) 대비 등락을 보여준다. (Yahoo 선물 심볼 = "XX=F")
export const FUTURES_GROUPS = [
  {
    key: 'index',
    title: '지수 선물',
    items: [
      { symbol: 'ES=F', label: 'S&P 500 (ES)', kind: 'index' },
      { symbol: 'NQ=F', label: '나스닥 100 (NQ)', kind: 'index' },
      { symbol: 'YM=F', label: '다우 (YM)', kind: 'index' },
      { symbol: 'RTY=F', label: '러셀 2000 (RTY)', kind: 'index' },
    ],
  },
  {
    key: 'rates',
    title: '미국 국채 선물',
    items: [
      { symbol: 'ZT=F', label: '2년물 (ZT)', kind: 'index' },
      { symbol: 'ZF=F', label: '5년물 (ZF)', kind: 'index' },
      { symbol: 'ZN=F', label: '10년물 (ZN)', kind: 'index' },
      { symbol: 'ZB=F', label: '30년물 (ZB)', kind: 'index' },
    ],
  },
  {
    key: 'energy',
    title: '에너지 · 금속',
    items: [
      { symbol: 'CL=F', label: 'WTI 원유', kind: 'price' },
      { symbol: 'BZ=F', label: '브렌트유', kind: 'price' },
      { symbol: 'NG=F', label: '천연가스', kind: 'price' },
      { symbol: 'GC=F', label: '금', kind: 'price' },
      { symbol: 'SI=F', label: '은', kind: 'price' },
      { symbol: 'HG=F', label: '구리', kind: 'price' },
    ],
  },
  {
    key: 'agri',
    title: '농산물 (¢/부셸)',
    items: [
      { symbol: 'ZC=F', label: '옥수수', kind: 'index' },
      { symbol: 'ZS=F', label: '대두', kind: 'index' },
      { symbol: 'ZW=F', label: '밀', kind: 'index' },
    ],
  },
  {
    key: 'fxcrypto',
    title: '통화 · 암호 선물',
    items: [
      { symbol: '6E=F', label: '유로 (6E)', kind: 'fx' },
      { symbol: '6J=F', label: '엔 (6J)', kind: 'fx' },
      { symbol: 'BTC=F', label: '비트코인 (CME)', kind: 'price' },
    ],
  },
]

export const ALL_FUTURES_SYMBOLS = FUTURES_GROUPS.flatMap((g) => g.items.map((i) => i.symbol))

// YYYY-MM-DD (n일 전)
function isoDaysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// FRED 일별 시리즈(예: 국채수익률 DGS*)를 Tile이 쓰는 data 형태로 변환.
// 금리는 전일 대비 %p 변화가 의미 있으므로 change(절대차)를 그대로 보존한다.
async function fetchFredTile(id) {
  const s = await fredSeries(id, isoDaysAgo(75)) // 최근 ~75일(영업일 ≈ 50)
  if (!s.length) throw new Error('데이터 없음')
  const last = s[s.length - 1]
  const prev = s[s.length - 2]
  const change = prev ? last.value - prev.value : null
  const ms = (date) => Date.parse(`${date}T00:00:00Z`)
  return {
    symbol: id,
    currency: '',
    exchangeName: 'FRED',
    price: last.value,
    prevClose: prev ? prev.value : null,
    change,
    changePct: prev && prev.value ? (change / prev.value) * 100 : null,
    marketTime: ms(last.date),
    series: s.slice(-45).map((p) => ({ time: ms(p.date), price: p.value })),
    ohlc: [],
  }
}

/**
 * 여러 지표의 스냅샷을 조회한다. 원소는 심볼 문자열 또는 {symbol, fred} 아이템.
 * item.fred가 있으면 FRED 일별로, 없으면 Yahoo 1일 차트로 받는다.
 * Yahoo 레이트리밋은 yahoo.js의 전역 게이트가 처리하므로 여기선 큐 투입만 제한한다.
 * 실패 항목은 status:'error'로 보존한다(추정치로 채우지 않음).
 * @returns {Object} symbol -> { status:'ok', data } | { status:'error', error }
 */
export async function fetchMacroSnapshot(list, concurrency = 6) {
  const out = {}
  let cursor = 0
  async function worker() {
    while (cursor < list.length) {
      const raw = list[cursor++]
      const it = typeof raw === 'string' ? { symbol: raw } : raw
      try {
        const data = it.fred
          ? await fetchFredTile(it.fred)
          : await fetchChart(it.symbol, { range: '1d', interval: '5m' })
        out[it.symbol] = { status: 'ok', data }
      } catch (e) {
        out[it.symbol] = { status: 'error', error: (e && e.message) || '데이터 없음' }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker))
  return out
}

/** kind에 맞는 값 포맷. value가 없으면 '-' */
export function formatValue(value, kind) {
  if (value == null || !Number.isFinite(value)) return '-'
  switch (kind) {
    case 'rate':
      return `${value.toFixed(3)}%`
    case 'fx': {
      const d = Math.abs(value) >= 100 ? 2 : 4
      return value.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
    }
    case 'price':
      return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    case 'index':
    default:
      return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
}
