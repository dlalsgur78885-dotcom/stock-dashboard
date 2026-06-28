import { useState, useEffect } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  Cell,
} from 'recharts'
import { fetchEarnings } from '../api/earnings'
import { compactMoney } from '../fundamental'

const fmtEps = (v) => (v == null ? '-' : v.toFixed(2))
const fmtPct = (v) => (v == null ? '-' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`)

function nextEarningsLabel(dates) {
  if (!dates || dates.length === 0) return { date: '발표일 미정', dday: null }
  const ms = dates[0] * 1000
  const date = new Date(ms).toISOString().slice(0, 10)
  const dday = Math.ceil((ms - Date.now()) / 86400000)
  return { date, dday }
}

// recharts SVG 속성엔 CSS 변수가 안 먹으므로 실제 hex 사용
const UP = '#27a644'
const DOWN = '#eb5757'
const AXIS = { fontSize: 11, fill: '#8a8f98' }
const GRID = '#23252a'

export default function Earnings({ symbol }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!symbol) {
      setData(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    setData(null)
    fetchEarnings(symbol)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [symbol])

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>
  if (loading) return <div className="panel-empty">실적 데이터 불러오는 중…</div>
  if (error) return <div className="panel-empty">불러오기 실패: {error}</div>
  if (!data) return null

  const { date, dday } = nextEarningsLabel(data.nextDates)
  const cur = data.currency

  // EPS 실제 vs 예상 차트 데이터
  const epsData = data.quarterly.map((q) => ({
    label: q.label,
    예상: q.estimate,
    실제: q.actual,
    beat: q.actual != null && q.estimate != null ? q.actual >= q.estimate : null,
  }))

  // 연간 매출/이익
  const finData = data.yearly.map((y) => ({ label: y.label, 매출: y.revenue, 순이익: y.earnings }))

  return (
    <div className="ern">
      {/* 다음 실적 발표 */}
      <div className="ern-next">
        <div className="ern-next-main">
          <span className="ern-eyebrow">다음 실적 발표</span>
          <span className="ern-date">{date}</span>
          {dday != null && (
            <span className={`ern-dday ${dday <= 7 ? 'soon' : ''}`}>
              {dday > 0 ? `D-${dday}` : dday === 0 ? 'D-DAY' : '발표 완료'}
            </span>
          )}
        </div>
        <div className="ern-next-est">
          <div className="ern-est">
            <span>예상 EPS</span>
            <strong>{fmtEps(data.nextEpsEstimate)}</strong>
            {data.nextEpsLow != null && data.nextEpsHigh != null && (
              <small>
                {fmtEps(data.nextEpsLow)}~{fmtEps(data.nextEpsHigh)}
              </small>
            )}
          </div>
          <div className="ern-est">
            <span>예상 매출</span>
            <strong>{compactMoney(data.nextRevenueEstimate, cur)}</strong>
          </div>
        </div>
      </div>

      {/* EPS 서프라이즈 */}
      {epsData.length > 0 && (
        <div className="ern-card">
          <div className="ern-card-title">EPS 서프라이즈 (실제 vs 예상)</div>
          <div className="ern-chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={epsData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: GRID }} tickLine={false} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface-3)',
                    border: '1px solid var(--hairline-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="예상" fill="#62666d" radius={[3, 3, 0, 0]} />
                <Bar dataKey="실제" radius={[3, 3, 0, 0]}>
                  {epsData.map((d, i) => (
                    <Cell key={i} fill={d.beat ? UP : DOWN} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 서프라이즈 이력 표 */}
          {data.history.length > 0 && (
            <table className="ern-table">
              <thead>
                <tr>
                  <th>분기</th>
                  <th>실제 EPS</th>
                  <th>예상 EPS</th>
                  <th>서프라이즈</th>
                  <th>결과</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((h, i) => (
                  <tr key={i}>
                    <td className="ern-q">{h.quarter}</td>
                    <td>{fmtEps(h.actual)}</td>
                    <td>{fmtEps(h.estimate)}</td>
                    <td className={h.surprisePct >= 0 ? 'up' : 'down'}>{fmtPct(h.surprisePct)}</td>
                    <td>
                      <span className={`ern-badge ${h.beat ? 'beat' : 'miss'}`}>
                        {h.beat ? '상회' : '하회'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* 연간 매출·이익 추이 */}
      {finData.length > 0 && (
        <div className="ern-card">
          <div className="ern-card-title">연간 매출 · 순이익 추이</div>
          <div className="ern-chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={finData} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: GRID }} tickLine={false} />
                <YAxis
                  tick={AXIS}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => compactMoney(v, cur)}
                  width={64}
                />
                <Tooltip
                  formatter={(v) => compactMoney(v, cur)}
                  contentStyle={{
                    background: 'var(--surface-3)',
                    border: '1px solid var(--hairline-strong)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="매출" fill="#5e6ad2" radius={[3, 3, 0, 0]} />
                <Bar dataKey="순이익" fill="#27a644" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 선행 추정치 */}
      {data.trend.length > 0 && (
        <div className="ern-card">
          <div className="ern-card-title">선행 추정치 (애널리스트 컨센서스)</div>
          <div className="ern-trend">
            {data.trend.map((t) => (
              <div key={t.period} className="ern-trend-item">
                <span className="ern-trend-label">{t.label}</span>
                <span className="ern-trend-eps">EPS {fmtEps(t.epsAvg)}</span>
                {t.growth != null && (
                  <span className={`ern-trend-growth ${t.growth >= 0 ? 'up' : 'down'}`}>
                    성장 {fmtPct(t.growth * 100)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="sec-note">출처: Yahoo Finance (지연 가능). EPS는 조정 기준일 수 있으며 서프라이즈는 컨센서스 대비입니다.</p>
    </div>
  )
}
