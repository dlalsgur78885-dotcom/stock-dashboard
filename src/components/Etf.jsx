import { useState, useEffect } from 'react'
import { fetchEtfProfile } from '../api/etf'
import { compactMoney } from '../fundamental'

const pct = (v) => (v == null || !Number.isFinite(v) ? '-' : `${(v * 100).toFixed(2)}%`)

function BarRow({ label, sub, value, max }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <li className="etf-bar-row">
      <div className="etf-bar-label">
        <span className="etf-bar-name">{label}</span>
        {sub && <span className="etf-bar-sub">{sub}</span>}
      </div>
      <div className="etf-bar-track">
        <div className="etf-bar-fill" style={{ width: `${w}%` }} />
      </div>
      <span className="etf-bar-val">{pct(value)}</span>
    </li>
  )
}

export default function Etf({ symbol }) {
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
    fetchEtfProfile(symbol)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [symbol])

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>
  if (loading) return <div className="panel-empty">ETF 정보 불러오는 중…</div>
  if (error) return <div className="panel-empty">불러오기 실패: {error}</div>
  if (!data) return null

  if (!data.isEtf) {
    return (
      <div className="panel-empty">
        <b>{data.name}</b> 은(는) ETF/펀드가 아닙니다.
        <br />
        <span style={{ fontSize: 12 }}>유형: {data.quoteType || '알 수 없음'} · 개별 종목은 기본적분석 탭을 이용하세요.</span>
      </div>
    )
  }

  const holdMax = Math.max(...data.holdings.map((h) => h.percent || 0), 0.0001)
  const sectorMax = Math.max(...data.sectors.map((s) => s.percent || 0), 0.0001)

  return (
    <div className="etf">
      <div className="etf-head">
        <div>
          <div className="etf-name">{data.name}</div>
          <div className="etf-meta">
            <span className="sec-tag">{data.symbol}</span>
            {data.category && <span className="sec-tag">{data.category}</span>}
            {data.family && <span className="sec-tag subtle">{data.family}</span>}
            {data.legalType && <span className="sec-tag subtle">{data.legalType}</span>}
          </div>
        </div>
      </div>

      {/* 핵심 지표 */}
      <div className="etf-kpis">
        <div className="etf-kpi">
          <span>운용보수(연)</span>
          <strong>{pct(data.expenseRatio)}</strong>
        </div>
        <div className="etf-kpi">
          <span>분배율(Yield)</span>
          <strong>{pct(data.yield)}</strong>
        </div>
        <div className="etf-kpi">
          <span>순자산(AUM)</span>
          <strong>{compactMoney(data.marketCap, data.currency)}</strong>
        </div>
        <div className="etf-kpi">
          <span>상위10 비중</span>
          <strong>{pct(data.topConcentration)}</strong>
        </div>
      </div>

      <div className="etf-grid">
        {/* 상위 보유종목 */}
        <div className="etf-card">
          <div className="etf-card-title">상위 보유종목</div>
          {data.holdings.length === 0 ? (
            <div className="panel-empty">보유종목 데이터 없음</div>
          ) : (
            <ul className="etf-bars">
              {data.holdings.map((h) => (
                <BarRow key={h.symbol || h.name} label={h.symbol || '-'} sub={h.name} value={h.percent} max={holdMax} />
              ))}
            </ul>
          )}
        </div>

        {/* 섹터 비중 */}
        <div className="etf-card">
          <div className="etf-card-title">섹터 비중</div>
          {data.sectors.length === 0 ? (
            <div className="panel-empty">섹터 데이터 없음</div>
          ) : (
            <ul className="etf-bars">
              {data.sectors.map((s) => (
                <BarRow key={s.key} label={s.label} value={s.percent} max={sectorMax} />
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 자산 배분 */}
      {data.allocation.length > 0 && (
        <div className="etf-card">
          <div className="etf-card-title">자산 배분</div>
          <div className="etf-alloc">
            {data.allocation.map((a) => (
              <div key={a.key} className="etf-alloc-item">
                <span className="etf-alloc-label">{a.label}</span>
                <span className="etf-alloc-val">{pct(a.percent)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="sec-note">
        출처: Yahoo Finance. 보유종목은 상위 10개만 제공되며 비중·구성은 지연될 수 있습니다.
      </p>
    </div>
  )
}
