import { useState, useEffect } from 'react'
import { fetchFundamentals } from '../api/fundamentals'
import {
  analyze,
  compactMoney,
  fmtMoney,
  RECO_LABEL,
  recoTone,
} from '../fundamental'

/** 0~100 점수 원형 게이지 (SVG) */
function ScoreRing({ score, verdict }) {
  const R = 52
  const C = 2 * Math.PI * R
  const pct = score == null ? 0 : score / 100
  // SVG 속성엔 CSS 변수가 안 먹으므로 실제 hex 사용
  const toneColor = {
    good: '#27a644',
    ok: '#8ec07c',
    mid: '#e0b341',
    bad: '#eb5757',
    na: '#62666d',
  }[verdict.tone]

  return (
    <div className="fund-ring">
      <svg viewBox="0 0 128 128" width="128" height="128">
        <circle cx="64" cy="64" r={R} fill="none" stroke="#34343a" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={R}
          fill="none"
          stroke={toneColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - pct)}
          transform="rotate(-90 64 64)"
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <div className="fund-ring-label">
        <span className="fund-ring-score">{score == null ? '—' : score}</span>
        <span className="fund-ring-verdict" style={{ color: toneColor }}>
          {verdict.label}
        </span>
      </div>
    </div>
  )
}

export default function Fundamentals({ symbol }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [showSummary, setShowSummary] = useState(false)

  useEffect(() => {
    if (!symbol) {
      setData(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    setShowSummary(false)
    fetchFundamentals(symbol)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [symbol])

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>
  if (loading && !data) return <div className="panel-empty">재무 데이터 불러오는 중…</div>
  if (error) return <div className="panel-empty">불러오기 실패: {error}</div>
  if (!data) return null

  const a = analyze(data)
  const cur = data.currency

  // 애널리스트 목표가 대비 상승여력
  const upside =
    data.targetMeanPrice != null && data.currentPrice
      ? (data.targetMeanPrice / data.currentPrice - 1) * 100
      : null

  return (
    <div className="fund">
      {/* 헤더: 종목 정보 + 종합 점수 */}
      <div className="fund-head">
        <div className="fund-head-info">
          <div className="fund-name">{data.name}</div>
          <div className="fund-meta">
            <span className="fund-sym">{data.symbol}</span>
            {data.sector && <span className="fund-tag">{data.sector}</span>}
            {data.industry && <span className="fund-tag subtle">{data.industry}</span>}
          </div>
          <div className="fund-kpis">
            <div className="fund-kpi">
              <span>시가총액</span>
              <strong>{compactMoney(data.marketCap, cur)}</strong>
            </div>
            <div className="fund-kpi">
              <span>EPS (TTM)</span>
              <strong>{data.trailingEps != null ? fmtMoney(data.trailingEps, cur) : '-'}</strong>
            </div>
            <div className="fund-kpi">
              <span>BPS</span>
              <strong>{data.bookValue != null ? fmtMoney(data.bookValue, cur) : '-'}</strong>
            </div>
            <div className="fund-kpi">
              <span>베타</span>
              <strong>{data.beta != null ? data.beta.toFixed(2) : '-'}</strong>
            </div>
          </div>
        </div>
        <div className="fund-head-score">
          <ScoreRing score={a.overall} verdict={a.verdict} />
          <div className="fund-score-caption">종합 펀더멘털 점수</div>
        </div>
      </div>

      {/* 애널리스트 컨센서스 */}
      {(data.recommendationKey || data.targetMeanPrice != null) && (
        <div className="fund-analyst">
          <div className="fund-analyst-left">
            <span className="fund-section-eyebrow">애널리스트 컨센서스</span>
            {data.recommendationKey && (
              <span className={`fund-reco ${recoTone(data.recommendationKey)}`}>
                {RECO_LABEL[data.recommendationKey] || data.recommendationKey}
              </span>
            )}
            {data.numberOfAnalystOpinions != null && (
              <span className="fund-analyst-count">애널리스트 {data.numberOfAnalystOpinions}명</span>
            )}
          </div>
          {data.targetMeanPrice != null && (
            <div className="fund-target">
              <span className="fund-target-label">목표주가(평균)</span>
              <span className="fund-target-price">{fmtMoney(data.targetMeanPrice, cur)}</span>
              {upside != null && (
                <span className={`fund-upside ${upside >= 0 ? 'up' : 'down'}`}>
                  {upside >= 0 ? '▲' : '▼'} {Math.abs(upside).toFixed(1)}%
                </span>
              )}
              <span className="fund-target-range">
                {fmtMoney(data.targetLowPrice, cur)} ~ {fmtMoney(data.targetHighPrice, cur)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 카테고리별 지표 카드 */}
      <div className="fund-grid">
        {a.cats.map((c) => (
          <div key={c.key} className="fund-card">
            <div className="fund-card-head">
              <div className="fund-card-title">
                <span className="fund-card-name">{c.label}</span>
                <span className="fund-card-desc">{c.desc}</span>
              </div>
              {c.score != null && (
                <span className={`fund-card-score ${scoreTone(c.score)}`}>{c.score}</span>
              )}
            </div>
            <ul className="fund-rows">
              {c.rows.map((row) => (
                <li key={row.key} className="fund-row" title={row.hint}>
                  <span className={`fund-dot ${row.grade || 'na'}`} />
                  <span className="fund-row-label">{row.label}</span>
                  <span className={`fund-row-value ${row.grade || 'na'}`}>{row.display}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* 기업 개요 */}
      {data.summary && (
        <div className="fund-about">
          <button className="fund-about-toggle" onClick={() => setShowSummary((v) => !v)}>
            기업 개요 {showSummary ? '▲' : '▼'}
          </button>
          {showSummary && (
            <div className="fund-about-body">
              <p>{data.summary}</p>
              <div className="fund-about-meta">
                {data.employees != null && <span>임직원 {data.employees.toLocaleString('ko-KR')}명</span>}
                {data.country && <span>{data.country}</span>}
                {data.website && (
                  <a href={data.website} target="_blank" rel="noreferrer">
                    웹사이트 ↗
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <p className="fund-disclaimer">
        지표는 Yahoo Finance 기준이며 일부 항목은 누락될 수 있습니다. 점수는 단순화된 기준에 따른 참고용이며 투자 권유가 아닙니다.
      </p>
    </div>
  )
}

function scoreTone(s) {
  if (s >= 75) return 'good'
  if (s >= 55) return 'ok'
  if (s >= 40) return 'mid'
  return 'bad'
}
