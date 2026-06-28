import { useState, useEffect, useRef } from 'react'
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  CrosshairMode,
} from 'lightweight-charts'
import { fetchChart, formatPrice } from '../api/yahoo'
import { INDICATOR_GROUPS, getType, defaultParams, PALETTE } from '../indicators'
import { useLocalStorage } from '../hooks/useLocalStorage'

// 봉 종류
const INTERVALS = [
  { label: '일봉', value: '1d' },
  { label: '주봉', value: '1wk' },
  { label: '월봉', value: '1mo' },
]

const SERIES_TYPE = { Line: LineSeries, Histogram: HistogramSeries }

const C = {
  up: '#27a644',
  down: '#eb5757',
  inkSubtle: '#8a8f98',
  surface1: '#0f1011',
  hairline: '#23252a',
  crosshair: '#5e6ad2',
}

// ---- 날짜 헬퍼 (브라우저 로컬 시간 기준) ----
const fmtDate = (d) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
const today = () => fmtDate(new Date())
function ago({ months = 0, years = 0 }) {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  d.setMonth(d.getMonth() - months)
  return fmtDate(d)
}
// 'YYYY-MM-DD' -> UNIX 초
const toSec = (str, endOfDay = false) =>
  Math.floor(new Date(`${str}T${endOfDay ? '23:59:59' : '00:00:00'}`).getTime() / 1000)

// 빠른 기간 프리셋 (시작일을 설정, 종료일은 오늘)
const PRESETS = [
  { label: '1개월', from: () => ago({ months: 1 }) },
  { label: '3개월', from: () => ago({ months: 3 }) },
  { label: '6개월', from: () => ago({ months: 6 }) },
  { label: '1년', from: () => ago({ years: 1 }) },
  { label: '5년', from: () => ago({ years: 5 }) },
  { label: '전체', from: () => '1970-01-01' },
]

function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
}

export default function StockChart({ symbol }) {
  const [barInterval, setBarInterval] = useState('1d') // 일봉 기본 (전역 setInterval 섀도잉 방지)
  const [fromDate, setFromDate] = useState(() => ago({ years: 1 }))
  const [toDate, setToDate] = useState(() => today())

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const [active, setActive] = useLocalStorage('sd_indicators_v2', [
    { id: 'sma20', type: 'sma', params: { period: 20 }, color: '#f5a623' },
    { id: 'sma50', type: 'sma', params: { period: 50 }, color: '#2f81f7' },
  ])
  const [menuOpen, setMenuOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [emptyIds, setEmptyIds] = useState(() => new Set()) // 데이터 부족으로 안 그려진 지표
  const barRef = useRef(null)

  // ── 그리기(drawing) 상태 ──
  const [drawTool, setDrawTool] = useState('none') // none | trend | hline
  const [drawings, setDrawings] = useState([]) // 추세선 {id,type:'trend',a,b} / 수평선 {id,type:'hline',price}
  const [pending, setPending] = useState(null) // 추세선 첫 점 {time,price}
  const [cursor, setCursor] = useState(null) // 미리보기용 커서 {time,price}
  const [, setViewTick] = useState(0) // 뷰 변경 시 오버레이 좌표 재계산 트리거
  const drawToolRef = useRef('none')
  const pendingRef = useRef(null)
  useEffect(() => {
    drawToolRef.current = drawTool
  }, [drawTool])
  useEffect(() => {
    pendingRef.current = pending
  }, [pending])

  const containerRef = useRef(null)
  const chartRef = useRef(null)
  const candleRef = useRef(null)
  const volumeRef = useRef(null)
  const indicatorSeriesRef = useRef([])

  const paneCount = active.filter((a) => getType(a.type)?.kind === 'pane').length
  const chartHeight = 380 + paneCount * 150

  // 활성 프리셋 판별 (시작일이 프리셋과 일치하고 종료일이 오늘이면 하이라이트)
  const activePreset = toDate === today() ? PRESETS.find((p) => p.from() === fromDate)?.label : null

  // 차트 1회 생성
  useEffect(() => {
    if (!containerRef.current) return
    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { color: C.surface1 },
        textColor: C.inkSubtle,
        fontFamily: "'Inter', -apple-system, system-ui, sans-serif",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { color: C.hairline }, horzLines: { color: C.hairline } },
      rightPriceScale: { borderColor: C.hairline },
      timeScale: { borderColor: C.hairline, timeVisible: false, secondsVisible: false },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: C.crosshair, width: 1, labelBackgroundColor: C.crosshair },
        horzLine: { color: C.crosshair, width: 1, labelBackgroundColor: C.crosshair },
      },
    })

    const candle = chart.addSeries(CandlestickSeries, {
      upColor: C.up,
      downColor: C.down,
      borderUpColor: C.up,
      borderDownColor: C.down,
      wickUpColor: C.up,
      wickDownColor: C.down,
    })
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
    })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })

    chartRef.current = chart
    candleRef.current = candle
    volumeRef.current = volume
    setViewTick((t) => t + 1) // 차트 생성 후 오버레이가 좌표 계산하도록 1회 렌더
    return () => {
      chart.remove()
      chartRef.current = null
    }
  }, [])

  // 그리기: 클릭/마우스이동/뷰변경 구독 (1회). 최신 도구/대기점은 ref로 읽어 stale 방지
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const ts = chart.timeScale()
    let raf = 0
    const bump = () => {
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; setViewTick((t) => t + 1) })
    }
    const onClick = (param) => {
      const tool = drawToolRef.current
      if (tool === 'none' || !param.point || param.time == null) return
      const price = candleRef.current.coordinateToPrice(param.point.y)
      if (price == null) return
      if (tool === 'hline') {
        setDrawings((d) => [...d, { id: newId(), type: 'hline', price }])
        setDrawTool('none')
      } else if (tool === 'trend') {
        if (!pendingRef.current) {
          setPending({ time: param.time, price })
        } else {
          const a = pendingRef.current
          setDrawings((d) => [...d, { id: newId(), type: 'trend', a, b: { time: param.time, price } }])
          setPending(null)
          setCursor(null)
          setDrawTool('none')
        }
      }
    }
    const onMove = (param) => {
      if (drawToolRef.current === 'trend' && pendingRef.current && param.point && param.time != null) {
        const price = candleRef.current.coordinateToPrice(param.point.y)
        if (price != null) setCursor({ time: param.time, price })
      }
      bump()
    }
    chart.subscribeClick(onClick)
    chart.subscribeCrosshairMove(onMove)
    ts.subscribeVisibleLogicalRangeChange(bump)
    return () => {
      chart.unsubscribeClick(onClick)
      chart.unsubscribeCrosshairMove(onMove)
      ts.unsubscribeVisibleLogicalRangeChange(bump)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  // 종목이 바뀌면 그림 초기화 (선은 해당 종목 차트에 속함)
  useEffect(() => {
    setDrawings([])
    setPending(null)
    setCursor(null)
    setDrawTool('none')
  }, [symbol])

  // 시세 로드 (절대 기간 모드)
  useEffect(() => {
    if (!symbol) return
    const p1 = toSec(fromDate)
    const p2 = toSec(toDate, true)
    if (!(p2 > p1)) {
      setError('시작일이 종료일보다 늦습니다')
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchChart(symbol, { period1: p1, period2: p2, interval: barInterval })
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [symbol, barInterval, fromDate, toDate])

  // 캔들 + 거래량 반영
  useEffect(() => {
    if (!chartRef.current || !data?.ohlc) return
    candleRef.current.setData(
      data.ohlc.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close }))
    )
    volumeRef.current.setData(
      data.ohlc.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(39,166,68,0.5)' : 'rgba(235,87,87,0.5)',
      }))
    )
    chartRef.current.timeScale().fitContent()
  }, [data])

  // 지표 reconcile
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !data?.ohlc) return
    for (const s of indicatorSeriesRef.current) {
      try {
        chart.removeSeries(s)
      } catch {
        // 이미 제거됨
      }
    }
    indicatorSeriesRef.current = []

    let nextPane = 1
    const paneOf = {}
    for (const inst of active) {
      if (getType(inst.type)?.kind === 'pane') paneOf[inst.id] = nextPane++
    }
    const empties = new Set()
    for (const inst of active) {
      const def = getType(inst.type)
      if (!def) continue
      const paneIndex = def.kind === 'overlay' ? 0 : paneOf[inst.id]
      let points = 0
      for (const spec of def.build(data.ohlc, inst.params, inst.color)) {
        points += spec.data.length
        const s = chart.addSeries(SERIES_TYPE[spec.type], spec.options || {}, paneIndex)
        s.setData(spec.data)
        for (const pl of spec.priceLines || []) {
          s.createPriceLine({ price: pl.price, color: pl.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true })
        }
        indicatorSeriesRef.current.push(s)
      }
      if (points === 0) empties.add(inst.id) // 데이터 부족 → 안 그려짐
    }
    // 변경됐을 때만 상태 갱신 (불필요한 렌더 방지)
    setEmptyIds((prev) =>
      prev.size === empties.size && [...empties].every((id) => prev.has(id)) ? prev : empties
    )

    try {
      const panes = chart.panes()
      if (panes[0]) panes[0].setStretchFactor(3)
      for (let i = 1; i < panes.length; i++) panes[i]?.setStretchFactor(1)
    } catch {
      // 미지원 시 무시
    }
  }, [data, active])

  // 메뉴/설정 팝오버 바깥 클릭 시 닫기
  useEffect(() => {
    function handler(e) {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setMenuOpen(false)
        setEditingId(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  function applyPreset(p) {
    setFromDate(p.from())
    setToDate(today())
  }
  function addIndicator(type) {
    setActive((prev) => [
      ...prev,
      { id: newId(), type, params: defaultParams(type), color: PALETTE[prev.length % PALETTE.length] },
    ])
    setMenuOpen(false)
  }
  function removeIndicator(id) {
    setActive((prev) => prev.filter((a) => a.id !== id))
    if (editingId === id) setEditingId(null)
  }
  function updateParam(id, key, value) {
    setActive((prev) => prev.map((a) => (a.id === id ? { ...a, params: { ...a.params, [key]: value } } : a)))
  }

  if (!symbol) {
    return <div className="panel-empty">관심종목을 선택하면 차트가 표시됩니다.</div>
  }

  const up = (data?.changePct ?? 0) >= 0
  const barCount = data?.ohlc?.length ?? 0

  // 그리기 좌표 변환 (논리시각/가격 → 화면 픽셀). 렌더 시 차트 좌표계로 계산.
  const toXY = (pt) => {
    const ch = chartRef.current
    const cs = candleRef.current
    if (!ch || !cs) return null
    const x = ch.timeScale().timeToCoordinate(pt.time)
    const y = cs.priceToCoordinate(pt.price)
    return x == null || y == null ? null : { x, y }
  }
  const paneWidth = chartRef.current?.timeScale().width() ?? 0
  const DRAW = '#5e6ad2'

  return (
    <div className="chart-panel">
      <div className="chart-header">
        <div>
          <div className="chart-symbol">{data?.symbol || symbol}</div>
          <div className="chart-exch">{data?.exchangeName || ''}</div>
        </div>
        {data && data.price != null && (
          <div className="chart-quote">
            <div className="chart-price">{formatPrice(data.price, data.currency)}</div>
            <div className={`chart-change ${up ? 'up' : 'down'}`}>
              {up ? '▲' : '▼'} {formatPrice(Math.abs(data.change), data.currency)} (
              {Math.abs(data.changePct ?? 0).toFixed(2)}%)
            </div>
          </div>
        )}
      </div>

      {/* 봉 종류 + 기간 */}
      <div className="chart-controls">
        <div className="ctrl-group">
          <span className="ctrl-label">봉 종류</span>
          <div className="seg">
            {INTERVALS.map((iv) => (
              <button
                key={iv.value}
                className={barInterval === iv.value ? 'active' : ''}
                onClick={() => setBarInterval(iv.value)}
              >
                {iv.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ctrl-group">
          <span className="ctrl-label">기간</span>
          <input
            type="date"
            className="date-input"
            value={fromDate}
            max={toDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <span className="date-sep">~</span>
          <input
            type="date"
            className="date-input"
            value={toDate}
            min={fromDate}
            max={today()}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>

        <div className="seg presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              className={activePreset === p.label ? 'active' : ''}
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 지표 툴바 */}
      <div className="indicator-bar" ref={barRef}>
        <div className="indicator-add">
          <button className="ind-btn" onClick={() => setMenuOpen((o) => !o)}>
            + 지표
          </button>
          {menuOpen && (
            <div className="ind-menu">
              {INDICATOR_GROUPS.map((g) => (
                <div key={g.group} className="ind-menu-group">
                  <div className="ind-menu-head">{g.group}</div>
                  {g.items.map((t) => (
                    <button key={t.type} className="ind-menu-item" onClick={() => addIndicator(t.type)}>
                      {t.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {active.map((inst) => {
          const def = getType(inst.type)
          if (!def) return null
          const insufficient = emptyIds.has(inst.id)
          return (
            <span
              className={`ind-chip ${editingId === inst.id ? 'editing' : ''} ${insufficient ? 'warn' : ''}`}
              key={inst.id}
            >
              <span className="ind-dot" style={{ background: inst.color }} />
              {def.name(inst.params)}
              {insufficient && (
                <span
                  className="ind-warn"
                  title={`데이터 부족: 현재 ${barCount}봉으로는 그릴 수 없습니다\n기간을 늘리거나 봉 종류를 작게 하세요`}
                >
                  ⚠
                </span>
              )}
              <button className="ind-cog" title="설정" onClick={() => setEditingId((id) => (id === inst.id ? null : inst.id))}>
                ⚙
              </button>
              <button className="ind-x" title="제거" onClick={() => removeIndicator(inst.id)}>
                ×
              </button>
              {editingId === inst.id && (
                <div className="ind-settings">
                  <div className="ind-settings-title">{def.label}</div>
                  {def.params.map((p) => (
                    <label key={p.key} className="ind-field">
                      <span>{p.label}</span>
                      <input
                        type="number"
                        min={p.min ?? 1}
                        step={p.step ?? 1}
                        value={inst.params[p.key] ?? ''}
                        onChange={(e) => updateParam(inst.id, p.key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              )}
            </span>
          )
        })}
      </div>

      {/* 그리기 툴바 */}
      <div className="draw-bar">
        <span className="ctrl-label">그리기</span>
        <div className="seg">
          <button
            className={drawTool === 'none' ? 'active' : ''}
            onClick={() => { setDrawTool('none'); setPending(null); setCursor(null) }}
          >
            ⤧ 커서
          </button>
          <button
            className={drawTool === 'trend' ? 'active' : ''}
            onClick={() => { setDrawTool('trend'); setPending(null); setCursor(null) }}
          >
            ╱ 추세선
          </button>
          <button
            className={drawTool === 'hline' ? 'active' : ''}
            onClick={() => { setDrawTool('hline'); setPending(null); setCursor(null) }}
          >
            ─ 수평선
          </button>
        </div>
        <button className="ind-btn" disabled={!drawings.length} onClick={() => setDrawings((d) => d.slice(0, -1))}>
          되돌리기
        </button>
        <button className="ind-btn" disabled={!drawings.length} onClick={() => { setDrawings([]); setPending(null); setCursor(null) }}>
          전체 지우기
        </button>
        {drawTool === 'trend' && (
          <span className="toolbar-hint">{pending ? '두 번째 점을 클릭하세요' : '시작점을 클릭하세요'}</span>
        )}
        {drawTool === 'hline' && <span className="toolbar-hint">가격 위치를 클릭하세요</span>}
      </div>

      <div className={`chart-body ${drawTool !== 'none' ? 'drawing' : ''}`} style={{ minHeight: chartHeight }}>
        <div ref={containerRef} className="tv-chart" style={{ height: chartHeight }} />

        {/* 그리기 오버레이 (차트 좌표계와 동기화, 클릭은 차트로 통과) */}
        <svg className="draw-overlay">
          {drawings.map((dw) => {
            if (dw.type === 'hline') {
              const y = candleRef.current?.priceToCoordinate(dw.price)
              if (y == null) return null
              return (
                <line key={dw.id} x1={0} y1={y} x2={paneWidth} y2={y} stroke={DRAW} strokeWidth={1.5} strokeDasharray="6 3" />
              )
            }
            const a = toXY(dw.a)
            const b = toXY(dw.b)
            if (!a || !b) return null
            return (
              <g key={dw.id}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={DRAW} strokeWidth={1.5} />
                <circle cx={a.x} cy={a.y} r={3} fill={DRAW} />
                <circle cx={b.x} cy={b.y} r={3} fill={DRAW} />
              </g>
            )
          })}
          {/* 추세선 미리보기 (첫 점 → 커서) */}
          {drawTool === 'trend' && pending && cursor && (() => {
            const a = toXY(pending)
            const b = toXY(cursor)
            if (!a || !b) return null
            return (
              <g>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#828fff" strokeWidth={1.5} strokeDasharray="4 3" />
                <circle cx={a.x} cy={a.y} r={3} fill="#828fff" />
              </g>
            )
          })()}
        </svg>

        {loading && <div className="chart-overlay">차트 불러오는 중…</div>}
        {error && <div className="chart-overlay error">⚠ {error}</div>}
      </div>
    </div>
  )
}
