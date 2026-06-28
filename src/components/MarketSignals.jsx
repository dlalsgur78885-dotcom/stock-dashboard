import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { SIGNAL_GROUPS, SIGNAL_DEFS, SIGNAL_CHART, fetchMarketSignals } from '../api/macro-signals'

// 차트 모달(recharts)은 카드 클릭 시에만 필요 → lazy 로드로 랜딩 번들에서 제외
const SignalChartModal = lazy(() => import('./SignalChartModal'))

const REFRESH_MS = 10 * 60_000 // 10분 (거시지표는 자주 안 변함)

const LEVEL_DOT = { ok: '🟢', warn: '🟡', danger: '🔴' }

// calm-break는 z-score·트리거 4개·무엇이 깨졌는지가 모두 담겨 정보량이 많다.
// 한 줄 값으로는 안 읽히므로 트리거를 칩으로 펼친 전용 카드로 보여준다.
function CalmWatchCard({ def, entry }) {
  if (!entry || entry.status !== 'ok') {
    return (
      <div className="sig-card calm-card">
        <div className="sig-label">{def.label}</div>
        <div className="sig-value muted">
          {entry?.status === 'error' ? '데이터 없음' : '불러오는 중…'}
        </div>
      </div>
    )
  }
  const x = entry.extra || {}
  const st = def.status(entry.value, x)
  const triggers = x.triggers || []
  const foot = !x.hot
    ? '밸류가 거품권(z≥1.5)일 때만 감시합니다 — 현재는 정상권이라 비활성.'
    : entry.value > 0
      ? '밸류 거품권에서 트리거가 깨졌습니다 — 1999말·2021말처럼 본격 하락이 시작되던 자리.'
      : '밸류는 극단이나 경기·신용·인플레는 아직 잠잠(calm 유지) — 후기 버블 국면.'

  return (
    <div className={`sig-card calm-card lv-${st.level}`}>
      <div className="sig-top">
        <span className="sig-label">calm-break 감시</span>
        <span className={`sig-badge lv-${st.level}`}>
          {LEVEL_DOT[st.level]} {st.text}
        </span>
      </div>

      <div className="calm-summary">
        <div className="calm-metric">
          <span className="calm-metric-val">z{x.z >= 0 ? '+' : ''}{x.z?.toFixed(1)}</span>
          <span className="calm-metric-label">{x.hot ? '밸류 거품권 (z≥1.5)' : '밸류 정상권'}</span>
        </div>
        <div className="calm-metric">
          <span className={`calm-metric-val ${entry.value > 0 ? 'down' : ''}`}>
            {entry.value}<span className="calm-metric-den">/{x.known}</span>
          </span>
          <span className="calm-metric-label">트리거 깨짐</span>
        </div>
      </div>

      <div className="calm-triggers">
        {triggers.map((t) => (
          <div
            key={t.key}
            className={`calm-trig ${t.broken ? 'broken' : t.known ? 'calm' : 'unknown'}`}
          >
            <span className="calm-trig-label">
              {t.broken ? '⚠' : t.known ? '✓' : '–'} {t.label}
            </span>
            <span className="calm-trig-val">{t.value}</span>
            <span className="calm-trig-state">
              {!t.known ? '결측' : t.broken ? '깨짐' : '정상'} · {t.thr}
            </span>
          </div>
        ))}
      </div>

      <div className="calm-foot">{foot}</div>
    </div>
  )
}

function SignalCard({ id, entry, onOpen }) {
  const def = SIGNAL_DEFS[id]
  if (!def) return null

  // 정보량이 많은 calm-break는 전용 레이아웃으로
  if (id === 'calmWatch') return <CalmWatchCard def={def} entry={entry} />

  const chartable = SIGNAL_CHART[id] && SIGNAL_CHART[id].kind !== 'none'
  const open = chartable ? () => onOpen(id) : undefined
  const cls = `sig-card ${chartable ? 'mc-clickable' : ''}`

  if (!entry || entry.status !== 'ok') {
    return (
      <div className={cls} onClick={open} title={chartable ? '차트 보기' : ''}>
        <div className="sig-label">{def.label}</div>
        <div className="sig-value muted">{entry?.status === 'error' ? '데이터 없음' : '불러오는 중…'}</div>
        <div className="sig-desc">{def.desc}</div>
      </div>
    )
  }

  const st = def.status ? def.status(entry.value, entry.extra) : null
  return (
    <div className={`${cls} ${st ? `lv-${st.level}` : ''}`} onClick={open} title={chartable ? '차트 보기' : ''}>
      <div className="sig-top">
        <span className="sig-label">{def.label}</span>
        {st && <span className={`sig-badge lv-${st.level}`}>{LEVEL_DOT[st.level]} {st.text}</span>}
      </div>
      <div className="sig-value">{def.fmt(entry.value, entry.extra)}</div>
      <div className="sig-desc">{def.desc}</div>
      {entry.asOf && (
        <div className="sig-asof">
          기준 {entry.asOf}
          {entry.extra?.gdpAsOf && ` · GDP ${entry.extra.gdpAsOf}(분기)`}
        </div>
      )}
    </div>
  )
}

export default function MarketSignals() {
  const [signals, setSignals] = useState({})
  const [loading, setLoading] = useState(false)
  const [chartId, setChartId] = useState(null) // 차트 모달로 띄울 신호

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSignals(await fetchMarketSignals())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  return (
    <div className="signals">
      <div className="mc-bar">
        <div className="mc-bar-left">
          <span className="mc-src">시장 신호등 · FRED · alternative.me</span>
          <span className="mc-delay">밸류에이션·경기·심리 판단지표</span>
        </div>
        <button className="refresh" onClick={load} disabled={loading} title="새로고침">
          ⟳
        </button>
      </div>

      {SIGNAL_GROUPS.map((g) => (
        <div key={g.key} className="mc-group">
          <div className="mc-group-title">{g.title}</div>
          <div className="sig-grid">
            {g.signals.map((id) => (
              <SignalCard key={id} id={id} entry={signals[id]} onOpen={setChartId} />
            ))}
          </div>
        </div>
      ))}

      <p className="mc-note">
        FRED(미 세인트루이스 연준)·alternative.me 실데이터. 값이 없으면 “데이터 없음”으로 표기하며 추정치로 채우지 않습니다.
        버핏지수는 Wilshire 5000 ÷ GDP 추정이며, 데이터 제공처 사정으로 일시적으로 비어 보일 수 있습니다. 카드를 클릭하면 과거 추이 차트가 열립니다.
      </p>

      {chartId && (
        <Suspense fallback={null}>
          <SignalChartModal id={chartId} onClose={() => setChartId(null)} />
        </Suspense>
      )}
    </div>
  )
}
