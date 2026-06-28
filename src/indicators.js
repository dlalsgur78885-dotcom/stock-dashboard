// 기술적 지표 레지스트리.
// 표준 지표는 technicalindicators 라이브러리(https://github.com/anandanand84/technicalindicators),
// 라이브러리에 없는 스토캐스틱 계열(SMI/UO/TSI/Fisher 등)은 직접 구현한다.
// 계산 결과는 build()에서 toLine()으로 캔들 타임스탬프에 정렬한다.

import {
  SMA,
  EMA,
  WMA,
  BollingerBands,
  VWAP,
  RSI,
  MACD,
  StochasticRSI,
  CCI,
  ADX,
  ATR,
  WilliamsR,
  MFI,
  OBV,
  ROC,
  AwesomeOscillator,
} from 'technicalindicators'

// ---- 입력값 보정 ----
const int = (v, d) => {
  const x = Math.floor(Number(v))
  return Number.isFinite(x) && x > 0 ? x : d
}
const flt = (v, d) => {
  const x = Number(v)
  return Number.isFinite(x) && x > 0 ? x : d
}

// ohlc -> 입력 배열들
const cols = (o) => ({
  open: o.map((c) => c.open),
  high: o.map((c) => c.high),
  low: o.map((c) => c.low),
  close: o.map((c) => c.close),
  volume: o.map((c) => c.volume),
  times: o.map((c) => c.time),
})

// 계산 결과를 타임스탬프에 정렬해 {time,value}[] 로.
// - 라이브러리 결과(짧은 배열): 끝맞춤(offset>0)
// - 직접 구현 결과(전체 길이 + warmup은 null): index 맞춤(offset=0), null은 건너뜀
function toLine(times, result, pick) {
  const off = times.length - result.length
  const out = []
  for (let i = 0; i < result.length; i++) {
    const v = pick ? pick(result[i]) : result[i]
    if (v == null || !Number.isFinite(v)) continue
    out.push({ time: times[off + i], value: v })
  }
  return out
}

// ---- 직접 구현용 헬퍼 (전체 길이 배열, warmup은 null) ----
function smaArr(arr, period) {
  const out = new Array(arr.length).fill(null)
  const buf = []
  let sum = 0
  let count = 0
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i]
    buf.push(v)
    if (v != null) {
      sum += v
      count++
    }
    if (buf.length > period) {
      const old = buf.shift()
      if (old != null) {
        sum -= old
        count--
      }
    }
    if (buf.length === period && count === period) out[i] = sum / period
  }
  return out
}
function emaArr(arr, period) {
  const out = new Array(arr.length).fill(null)
  const k = 2 / (period + 1)
  let prev = null
  let seedSum = 0
  let seedCount = 0
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i]
    if (v == null) {
      out[i] = prev // 시작부 null 구간
      continue
    }
    if (prev == null) {
      seedSum += v
      seedCount++
      if (seedCount === period) {
        prev = seedSum / period
        out[i] = prev
      }
    } else {
      prev = v * k + prev * (1 - k)
      out[i] = prev
    }
  }
  return out
}
// 구간 최고/최저
function rollHL(high, low, n, i) {
  let hh = -Infinity
  let ll = Infinity
  for (let j = i - n + 1; j <= i; j++) {
    if (high[j] > hh) hh = high[j]
    if (low[j] < ll) ll = low[j]
  }
  return [hh, ll]
}

// 스토캐스틱 (길이 / %K 평활 / %D)
function stochasticFull(high, low, close, kLen, kSmooth, dLen) {
  const n = close.length
  const rawK = new Array(n).fill(null)
  for (let i = kLen - 1; i < n; i++) {
    const [hh, ll] = rollHL(high, low, kLen, i)
    rawK[i] = hh === ll ? 50 : (100 * (close[i] - ll)) / (hh - ll)
  }
  const k = kSmooth > 1 ? smaArr(rawK, kSmooth) : rawK
  const d = smaArr(k, dLen)
  return { k, d }
}

// SMI (Stochastic Momentum Index)
function smiFull(high, low, close, n, s1, s2, sig) {
  const len = close.length
  const M = new Array(len).fill(null)
  const HL = new Array(len).fill(null)
  for (let i = n - 1; i < len; i++) {
    const [hh, ll] = rollHL(high, low, n, i)
    M[i] = close[i] - (hh + ll) / 2
    HL[i] = (hh - ll) / 2
  }
  const num = emaArr(emaArr(M, s1), s2)
  const den = emaArr(emaArr(HL, s1), s2)
  const smi = new Array(len).fill(null)
  for (let i = 0; i < len; i++) {
    if (num[i] != null && den[i] != null && den[i] !== 0) smi[i] = (100 * num[i]) / den[i]
  }
  return { smi, signal: emaArr(smi, sig) }
}

// Ultimate Oscillator
function uoFull(high, low, close, p1, p2, p3) {
  const len = close.length
  const bp = new Array(len).fill(null)
  const tr = new Array(len).fill(null)
  for (let i = 1; i < len; i++) {
    const prevC = close[i - 1]
    bp[i] = close[i] - Math.min(low[i], prevC)
    tr[i] = Math.max(high[i], prevC) - Math.min(low[i], prevC)
  }
  const sumWin = (arr, i, p) => {
    let s = 0
    for (let j = i - p + 1; j <= i; j++) {
      if (arr[j] == null) return null
      s += arr[j]
    }
    return s
  }
  const uo = new Array(len).fill(null)
  const maxP = Math.max(p1, p2, p3)
  for (let i = maxP; i < len; i++) {
    const a = sumWin(bp, i, p1) / sumWin(tr, i, p1)
    const b = sumWin(bp, i, p2) / sumWin(tr, i, p2)
    const c = sumWin(bp, i, p3) / sumWin(tr, i, p3)
    uo[i] = (100 * (4 * a + 2 * b + c)) / 7
  }
  return uo
}

// TSI (True Strength Index)
function tsiFull(close, longP, shortP, sig) {
  const len = close.length
  const m = new Array(len).fill(null)
  const am = new Array(len).fill(null)
  for (let i = 1; i < len; i++) {
    m[i] = close[i] - close[i - 1]
    am[i] = Math.abs(m[i])
  }
  const ds = emaArr(emaArr(m, longP), shortP)
  const das = emaArr(emaArr(am, longP), shortP)
  const tsi = new Array(len).fill(null)
  for (let i = 0; i < len; i++) {
    if (ds[i] != null && das[i] != null && das[i] !== 0) tsi[i] = (100 * ds[i]) / das[i]
  }
  return { tsi, signal: emaArr(tsi, sig) }
}

// Fisher Transform
function fisherFull(high, low, period) {
  const len = high.length
  const mp = high.map((h, i) => (h + low[i]) / 2)
  const fisher = new Array(len).fill(null)
  const trigger = new Array(len).fill(null)
  let val = 0
  let prevFish = 0
  for (let i = period - 1; i < len; i++) {
    const [hh, ll] = rollHL(mp, mp, period, i)
    const raw = hh === ll ? 0 : 2 * ((mp[i] - ll) / (hh - ll) - 0.5)
    val = 0.33 * raw + 0.67 * val
    val = Math.max(-0.999, Math.min(0.999, val))
    const f = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * prevFish
    trigger[i] = prevFish // 신호선 = 직전 Fisher (1봉 지연)
    fisher[i] = f
    prevFish = f
  }
  return { fisher, trigger }
}

export const PALETTE = ['#f5a623', '#2f81f7', '#00bcd4', '#b388ff', '#27a644', '#ff7ab6', '#e0b341', '#7c9cff']

const base = { priceLineVisible: false, lastValueVisible: false }
const HAIR = '#34343a'
const pl = (price, color = HAIR) => ({ price, color })

/** 지표 타입 레지스트리. group / kind / params / name / build(ohlc, params, color) */
export const INDICATOR_TYPES = [
  // ───────── 이동평균 · 오버레이 ─────────
  {
    type: 'sma', label: 'SMA · 단순이동평균', group: '이동평균·오버레이', kind: 'overlay',
    params: [{ key: 'period', label: '기간', default: 20 }],
    name: (p) => `SMA ${int(p.period, 20)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, SMA.calculate({ period: int(p.period, 20), values: close })), options: { ...base, color, lineWidth: 2 } }]
    },
  },
  {
    type: 'ema', label: 'EMA · 지수이동평균', group: '이동평균·오버레이', kind: 'overlay',
    params: [{ key: 'period', label: '기간', default: 20 }],
    name: (p) => `EMA ${int(p.period, 20)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, EMA.calculate({ period: int(p.period, 20), values: close })), options: { ...base, color, lineWidth: 2 } }]
    },
  },
  {
    type: 'wma', label: 'WMA · 가중이동평균', group: '이동평균·오버레이', kind: 'overlay',
    params: [{ key: 'period', label: '기간', default: 20 }],
    name: (p) => `WMA ${int(p.period, 20)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, WMA.calculate({ period: int(p.period, 20), values: close })), options: { ...base, color, lineWidth: 2 } }]
    },
  },
  {
    type: 'bb', label: '볼린저밴드', group: '이동평균·오버레이', kind: 'overlay',
    params: [
      { key: 'period', label: '기간', default: 20 },
      { key: 'stdDev', label: '표준편차', default: 2, min: 0.1, step: 0.1 },
    ],
    name: (p) => `BB ${int(p.period, 20)}, ${flt(p.stdDev, 2)}`,
    build: (o, p) => {
      const { close, times } = cols(o)
      const r = BollingerBands.calculate({ period: int(p.period, 20), values: close, stdDev: flt(p.stdDev, 2) })
      const line = 'rgba(94,105,209,0.7)'
      return [
        { type: 'Line', data: toLine(times, r, (x) => x.upper), options: { ...base, color: line, lineWidth: 1 } },
        { type: 'Line', data: toLine(times, r, (x) => x.middle), options: { ...base, color: 'rgba(94,105,209,0.45)', lineWidth: 1, lineStyle: 2 } },
        { type: 'Line', data: toLine(times, r, (x) => x.lower), options: { ...base, color: line, lineWidth: 1 } },
      ]
    },
  },
  {
    type: 'vwap', label: 'VWAP · 거래량가중평균', group: '이동평균·오버레이', kind: 'overlay',
    params: [],
    name: () => 'VWAP',
    build: (o, p, color) => {
      const { high, low, close, volume, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, VWAP.calculate({ high, low, close, volume })), options: { ...base, color, lineWidth: 2 } }]
    },
  },

  // ───────── 스토캐스틱 계열 ─────────
  {
    type: 'stoch', label: '스토캐스틱 (Full)', group: '스토캐스틱 계열', kind: 'pane',
    params: [
      { key: 'period', label: '길이(%K)', default: 14 },
      { key: 'kSmooth', label: '%K 평활', default: 1 },
      { key: 'signal', label: '%D', default: 3 },
    ],
    name: (p) => `Stoch ${int(p.period, 14)}/${int(p.kSmooth, 1)}/${int(p.signal, 3)}`,
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      const r = stochasticFull(high, low, close, int(p.period, 14), int(p.kSmooth, 1), int(p.signal, 3))
      return [
        { type: 'Line', data: toLine(times, r.k), options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(80), pl(20)] },
        { type: 'Line', data: toLine(times, r.d), options: { ...base, color, lineWidth: 1, lineStyle: 2 } },
      ]
    },
  },
  {
    type: 'stochrsi', label: '스토캐스틱 RSI', group: '스토캐스틱 계열', kind: 'pane',
    params: [
      { key: 'rsiPeriod', label: 'RSI 기간', default: 14 },
      { key: 'stochasticPeriod', label: 'Stoch 기간', default: 14 },
      { key: 'kPeriod', label: '%K', default: 3 },
      { key: 'dPeriod', label: '%D', default: 3 },
    ],
    name: (p) => `StochRSI ${int(p.rsiPeriod, 14)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      const r = StochasticRSI.calculate({
        values: close, rsiPeriod: int(p.rsiPeriod, 14), stochasticPeriod: int(p.stochasticPeriod, 14),
        kPeriod: int(p.kPeriod, 3), dPeriod: int(p.dPeriod, 3),
      })
      return [
        { type: 'Line', data: toLine(times, r, (x) => x.k), options: { ...base, color, lineWidth: 2 }, priceLines: [pl(80), pl(20)] },
        { type: 'Line', data: toLine(times, r, (x) => x.d), options: { ...base, color, lineWidth: 1, lineStyle: 2 } },
      ]
    },
  },
  {
    type: 'williamsr', label: 'Williams %R · 반전 스토캐스틱', group: '스토캐스틱 계열', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 14 }],
    name: (p) => `W%R ${int(p.period, 14)}`,
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      return [{
        type: 'Line', data: toLine(times, WilliamsR.calculate({ high, low, close, period: int(p.period, 14) })),
        options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(-20), pl(-80)],
      }]
    },
  },
  {
    type: 'smi', label: 'SMI · 스토캐스틱 모멘텀', group: '스토캐스틱 계열', kind: 'pane',
    params: [
      { key: 'period', label: '기간', default: 10 },
      { key: 'smooth1', label: '평활1', default: 3 },
      { key: 'smooth2', label: '평활2', default: 3 },
      { key: 'signal', label: '신호선', default: 10 },
    ],
    name: (p) => `SMI ${int(p.period, 10)}`,
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      const r = smiFull(high, low, close, int(p.period, 10), int(p.smooth1, 3), int(p.smooth2, 3), int(p.signal, 10))
      return [
        { type: 'Line', data: toLine(times, r.smi), options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(40), pl(-40)] },
        { type: 'Line', data: toLine(times, r.signal), options: { ...base, color, lineWidth: 1, lineStyle: 2 } },
      ]
    },
  },
  {
    type: 'fisher', label: 'Fisher Transform', group: '스토캐스틱 계열', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 9 }],
    name: (p) => `Fisher ${int(p.period, 9)}`,
    build: (o, p, color) => {
      const { high, low, times } = cols(o)
      const r = fisherFull(high, low, int(p.period, 9))
      return [
        { type: 'Line', data: toLine(times, r.fisher), options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(0)] },
        { type: 'Line', data: toLine(times, r.trigger), options: { ...base, color, lineWidth: 1, lineStyle: 2 } },
      ]
    },
  },

  // ───────── 모멘텀 · 오실레이터 ─────────
  {
    type: 'rsi', label: 'RSI', group: '모멘텀·오실레이터', kind: 'pane',
    params: [
      { key: 'period', label: '기간', default: 14 },
      { key: 'upper', label: '과매수선', default: 70 },
      { key: 'lower', label: '과매도선', default: 30 },
    ],
    name: (p) => `RSI ${int(p.period, 14)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      return [{
        type: 'Line', data: toLine(times, RSI.calculate({ period: int(p.period, 14), values: close })),
        options: { ...base, color, lineWidth: 2, lastValueVisible: true },
        priceLines: [pl(int(p.upper, 70)), pl(int(p.lower, 30))],
      }]
    },
  },
  {
    type: 'macd', label: 'MACD', group: '모멘텀·오실레이터', kind: 'pane',
    params: [
      { key: 'fast', label: '단기', default: 12 },
      { key: 'slow', label: '장기', default: 26 },
      { key: 'signal', label: '시그널', default: 9 },
    ],
    name: (p) => `MACD ${int(p.fast, 12)}/${int(p.slow, 26)}/${int(p.signal, 9)}`,
    build: (o, p) => {
      const { close, times } = cols(o)
      const r = MACD.calculate({
        values: close, fastPeriod: int(p.fast, 12), slowPeriod: int(p.slow, 26),
        signalPeriod: int(p.signal, 9), SimpleMAOscillator: false, SimpleMASignal: false,
      })
      return [
        {
          type: 'Histogram',
          data: toLine(times, r, (x) => x.histogram).map((d) => ({ ...d, color: d.value >= 0 ? 'rgba(39,166,68,0.5)' : 'rgba(235,87,87,0.5)' })),
          options: { ...base },
        },
        { type: 'Line', data: toLine(times, r, (x) => x.MACD), options: { ...base, color: '#2f81f7', lineWidth: 2 } },
        { type: 'Line', data: toLine(times, r, (x) => x.signal), options: { ...base, color: '#f5a623', lineWidth: 2 } },
      ]
    },
  },
  {
    type: 'cci', label: 'CCI', group: '모멘텀·오실레이터', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 20 }],
    name: (p) => `CCI ${int(p.period, 20)}`,
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      return [{
        type: 'Line', data: toLine(times, CCI.calculate({ high, low, close, period: int(p.period, 20) })),
        options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(100), pl(-100)],
      }]
    },
  },
  {
    type: 'roc', label: 'ROC · 변화율', group: '모멘텀·오실레이터', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 12 }],
    name: (p) => `ROC ${int(p.period, 12)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      return [{
        type: 'Line', data: toLine(times, ROC.calculate({ period: int(p.period, 12), values: close })),
        options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(0)],
      }]
    },
  },
  {
    type: 'ao', label: 'Awesome Oscillator', group: '모멘텀·오실레이터', kind: 'pane',
    params: [
      { key: 'fast', label: '단기', default: 5 },
      { key: 'slow', label: '장기', default: 34 },
    ],
    name: () => 'AO',
    build: (o, p) => {
      const { high, low, times } = cols(o)
      const data = toLine(times, AwesomeOscillator.calculate({ high, low, fastPeriod: int(p.fast, 5), slowPeriod: int(p.slow, 34) }))
      return [{
        type: 'Histogram',
        data: data.map((d, i) => ({ ...d, color: i > 0 && d.value < data[i - 1].value ? 'rgba(235,87,87,0.6)' : 'rgba(39,166,68,0.6)' })),
        options: { ...base },
      }]
    },
  },
  {
    type: 'uo', label: 'Ultimate Oscillator', group: '모멘텀·오실레이터', kind: 'pane',
    params: [
      { key: 'p1', label: '단기', default: 7 },
      { key: 'p2', label: '중기', default: 14 },
      { key: 'p3', label: '장기', default: 28 },
    ],
    name: () => 'UO',
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      const r = uoFull(high, low, close, int(p.p1, 7), int(p.p2, 14), int(p.p3, 28))
      return [{ type: 'Line', data: toLine(times, r), options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(70), pl(30)] }]
    },
  },
  {
    type: 'tsi', label: 'TSI · 진정강도', group: '모멘텀·오실레이터', kind: 'pane',
    params: [
      { key: 'long', label: '장기', default: 25 },
      { key: 'short', label: '단기', default: 13 },
      { key: 'signal', label: '신호선', default: 13 },
    ],
    name: (p) => `TSI ${int(p.long, 25)}/${int(p.short, 13)}`,
    build: (o, p, color) => {
      const { close, times } = cols(o)
      const r = tsiFull(close, int(p.long, 25), int(p.short, 13), int(p.signal, 13))
      return [
        { type: 'Line', data: toLine(times, r.tsi), options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(0)] },
        { type: 'Line', data: toLine(times, r.signal), options: { ...base, color, lineWidth: 1, lineStyle: 2 } },
      ]
    },
  },

  // ───────── 추세 ─────────
  {
    type: 'adx', label: 'ADX · 추세강도', group: '추세', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 14 }],
    name: (p) => `ADX ${int(p.period, 14)}`,
    build: (o, p) => {
      const { high, low, close, times } = cols(o)
      const r = ADX.calculate({ high, low, close, period: int(p.period, 14) })
      return [
        { type: 'Line', data: toLine(times, r, (x) => x.adx), options: { ...base, color: '#f7f8f8', lineWidth: 2, lastValueVisible: true }, priceLines: [pl(25)] },
        { type: 'Line', data: toLine(times, r, (x) => x.pdi), options: { ...base, color: '#27a644', lineWidth: 1 } },
        { type: 'Line', data: toLine(times, r, (x) => x.mdi), options: { ...base, color: '#eb5757', lineWidth: 1 } },
      ]
    },
  },
  {
    type: 'atr', label: 'ATR · 변동성', group: '추세', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 14 }],
    name: (p) => `ATR ${int(p.period, 14)}`,
    build: (o, p, color) => {
      const { high, low, close, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, ATR.calculate({ high, low, close, period: int(p.period, 14) })), options: { ...base, color, lineWidth: 2, lastValueVisible: true } }]
    },
  },

  // ───────── 거래량 ─────────
  {
    type: 'mfi', label: 'MFI · 자금흐름', group: '거래량', kind: 'pane',
    params: [{ key: 'period', label: '기간', default: 14 }],
    name: (p) => `MFI ${int(p.period, 14)}`,
    build: (o, p, color) => {
      const { high, low, close, volume, times } = cols(o)
      return [{
        type: 'Line', data: toLine(times, MFI.calculate({ high, low, close, volume, period: int(p.period, 14) })),
        options: { ...base, color, lineWidth: 2, lastValueVisible: true }, priceLines: [pl(80), pl(20)],
      }]
    },
  },
  {
    type: 'obv', label: 'OBV · 누적거래량', group: '거래량', kind: 'pane',
    params: [],
    name: () => 'OBV',
    build: (o, p, color) => {
      const { close, volume, times } = cols(o)
      return [{ type: 'Line', data: toLine(times, OBV.calculate({ close, volume })), options: { ...base, color, lineWidth: 2, lastValueVisible: true } }]
    },
  },
]

export function getType(type) {
  return INDICATOR_TYPES.find((t) => t.type === type)
}

export function defaultParams(type) {
  const t = getType(type)
  const o = {}
  for (const p of t.params) o[p.key] = p.default
  return o
}

export const INDICATOR_GROUPS = INDICATOR_TYPES.reduce((acc, t) => {
  const g = acc.find((x) => x.group === t.group)
  if (g) g.items.push(t)
  else acc.push({ group: t.group, items: [t] })
  return acc
}, [])
