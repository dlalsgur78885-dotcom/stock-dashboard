import { useState, useEffect, useMemo } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts'
import { SIGNAL_DEFS, fetchSignalHistory } from '../api/macro-signals'
import { RangeToggle, sliceByRange } from './ChartRange'

// recharts SVG 속성엔 CSS 변수가 안 먹으므로 실제 hex 사용
const INK_SUBTLE = '#8a8f98'
const INK_TERTIARY = '#62666d'
const HAIRLINE = '#23252a'
const LINE_COLOR = '#828fff'
const AXIS = { fontSize: 11, fill: INK_SUBTLE }

/** 신호 지표 과거 시계열 라인차트 모달 (recharts — lazy 로드로 랜딩 번들에서 분리) */
export default function SignalChartModal({ id, onClose }) {
  const def = SIGNAL_DEFS[id]
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [range, setRange] = useState('all')

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    fetchSignalHistory(id)
      .then((d) => {
        if (!alive) return
        if (!d || d.points.length === 0) setError('이 지표는 차트를 지원하지 않습니다')
        else setData(d)
      })
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [id])

  const unit = data?.unit || ''
  const last = data?.points?.[data.points.length - 1]
  // 선택 기간으로 자른 포인트(최신값/기준일은 전체의 마지막을 그대로 유지)
  const shown = useMemo(() => sliceByRange(data?.points, range), [data, range])

  return (
    <div className="mc-modal-backdrop" onClick={onClose}>
      <div className="mc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mc-modal-head">
          <div className="mc-modal-title">
            <span className="mc-modal-name">{def?.label || id}</span>
            {last && (
              <span className="mc-modal-sym">
                최신 {last.value.toFixed(2)}{unit} · {last.date}
              </span>
            )}
          </div>
          <button className="mc-modal-close" onClick={onClose} title="닫기 (Esc)">
            ×
          </button>
        </div>
        <div className="mc-modal-body">
          <div className="sig-modal-bar">
            {def?.desc && <p className="sig-modal-desc">{def.desc}</p>}
            {!loading && !error && <RangeToggle value={range} onChange={setRange} />}
          </div>
          {loading ? (
            <div className="panel-empty">차트 불러오는 중…</div>
          ) : error ? (
            <div className="panel-empty">{error}</div>
          ) : (
            <div className="modal-chart">
              <ResponsiveContainer>
                <LineChart data={shown} margin={{ top: 8, right: 56, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={HAIRLINE} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={AXIS}
                    axisLine={{ stroke: HAIRLINE }}
                    tickLine={false}
                    minTickGap={48}
                    tickFormatter={(d) => (range === '1y' ? String(d).slice(0, 7) : String(d).slice(0, 4))}
                  />
                  <YAxis
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    tickFormatter={(v) => `${v}${unit}`}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    formatter={(v) => [`${Number(v).toFixed(2)}${unit}`, def?.label || id]}
                    contentStyle={{
                      background: 'var(--surface-3)',
                      border: '1px solid var(--hairline-strong)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  {(data.refs || []).map((r, i) => (
                    <ReferenceLine
                      key={i}
                      y={r.y}
                      stroke={r.color || INK_TERTIARY}
                      strokeDasharray="4 3"
                      label={{ value: r.label, position: 'right', fontSize: 10, fill: r.color || INK_TERTIARY }}
                    />
                  ))}
                  <Line type="monotone" dataKey="value" stroke={LINE_COLOR} strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="sec-note">출처: FRED · alternative.me (실데이터). 점선은 판단 임계선입니다.</p>
        </div>
      </div>
    </div>
  )
}
