import { useState, useEffect, useMemo } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { fredSeries } from '../api/macro-signals'
import { RangeToggle, sliceByRange } from './ChartRange'

// recharts SVG 속성엔 CSS 변수가 안 먹으므로 실제 hex 사용
const INK_SUBTLE = '#8a8f98'
const HAIRLINE = '#23252a'
const LINE_COLOR = '#828fff'
const AXIS = { fontSize: 11, fill: INK_SUBTLE }

/**
 * FRED 일별 시리즈(국채수익률 등) 라인차트.
 * Yahoo 금리지수(^IRX 등)가 일봉 갱신을 멈춰, 거시 금리 타일의 상세차트를 이걸로 대체한다.
 * 길게(약 12년) 받아두고 기간 토글(1Y/5Y/전체)로 클라이언트에서 잘라 보여준다.
 * @param {string} fredId  예: 'DGS10'
 * @param {string} label   표시명
 * @param {string} unit    기본 '%'
 */
export default function FredRateChart({ fredId, label, unit = '%' }) {
  const [points, setPoints] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [range, setRange] = useState('5y')

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    const cosd = `${new Date().getFullYear() - 12}-01-01` // 길게 받아두고 토글로 자른다
    fredSeries(fredId, cosd)
      .then((s) => {
        if (!alive) return
        if (!s || s.length === 0) setError('데이터 없음')
        else setPoints(s)
      })
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [fredId])

  const last = points?.[points.length - 1]
  const shown = useMemo(() => sliceByRange(points, range), [points, range])

  if (loading) return <div className="panel-empty">차트 불러오는 중…</div>
  if (error) return <div className="panel-empty">{error}</div>

  return (
    <div>
      <div className="fred-chart-head">
        <span className="fred-chart-latest">
          최신 {last.value.toFixed(2)}
          {unit}
        </span>
        <span className="fred-chart-date">{last.date} 기준</span>
        <RangeToggle value={range} onChange={setRange} />
      </div>
      <div className="modal-chart">
        <ResponsiveContainer>
          <LineChart data={shown} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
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
              formatter={(v) => [`${Number(v).toFixed(2)}${unit}`, label || fredId]}
              labelFormatter={(d) => d}
              contentStyle={{
                background: 'var(--surface-3)',
                border: '1px solid var(--hairline-strong)',
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Line type="monotone" dataKey="value" stroke={LINE_COLOR} strokeWidth={1.6} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="sec-note">출처: FRED · {fredId} (일별 실데이터). Yahoo 금리지수 갱신 중단으로 대체.</p>
    </div>
  )
}
