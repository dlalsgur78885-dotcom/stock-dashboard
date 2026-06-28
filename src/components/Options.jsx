import { useState, useEffect, useMemo, useRef } from 'react'
import { fetchOptionChain, mergeByStrike } from '../api/options'

const fmtN = (v, d = 2) =>
  v == null || !Number.isFinite(v) ? '-' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
const fmtInt = (v) => (v == null || !Number.isFinite(v) ? '-' : v.toLocaleString('en-US'))
const fmtIV = (v) => (v == null || !Number.isFinite(v) ? '-' : `${(v * 100).toFixed(1)}%`)

function expLabel(epoch) {
  const d = new Date(epoch * 1000)
  const days = Math.round((epoch * 1000 - Date.now()) / 86400000)
  const date = d.toISOString().slice(0, 10)
  return { date, days: days < 0 ? 0 : days }
}

export default function Options({ symbol }) {
  const [chain, setChain] = useState(null)
  const [exp, setExp] = useState(null) // 선택 만기(epoch)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const atmRef = useRef(null)
  const wrapRef = useRef(null)

  // 심볼 변경 → 최초(가장 가까운 만기) 로드
  useEffect(() => {
    if (!symbol) {
      setChain(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    setChain(null)
    setExp(null)
    setShowAll(false)
    fetchOptionChain(symbol)
      .then((c) => {
        if (!alive) return
        setChain(c)
        setExp(c.expiration)
      })
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [symbol])

  // 만기 변경(최초 만기와 다를 때만 재요청)
  useEffect(() => {
    if (!chain || exp == null || exp === chain.expiration) return
    let alive = true
    setLoading(true)
    fetchOptionChain(symbol, exp)
      .then((c) => alive && setChain(c))
      .catch((e) => alive && setError(e.message || String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [exp]) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => (chain ? mergeByStrike(chain.calls, chain.puts) : []), [chain])

  // ATM(현재가에 가장 가까운 행사가) 인덱스
  const atmIdx = useMemo(() => {
    if (!chain?.price || rows.length === 0) return -1
    let best = 0
    let bestDiff = Infinity
    rows.forEach((r, i) => {
      const diff = Math.abs(r.strike - chain.price)
      if (diff < bestDiff) {
        bestDiff = diff
        best = i
      }
    })
    return best
  }, [rows, chain])

  // ATM ±18 행사가만 기본 표시
  const visibleRows = useMemo(() => {
    if (showAll || atmIdx < 0) return rows
    const from = Math.max(0, atmIdx - 18)
    const to = Math.min(rows.length, atmIdx + 19)
    return rows.slice(from, to)
  }, [rows, atmIdx, showAll])

  // ATM 행을 스크롤 영역 중앙으로 (페이지 점프 없이 표 내부만 스크롤)
  useEffect(() => {
    const wrap = wrapRef.current
    const row = atmRef.current
    if (!wrap || !row) return
    const id = requestAnimationFrame(() => {
      const wr = wrap.getBoundingClientRect()
      const rr = row.getBoundingClientRect()
      wrap.scrollTop += rr.top - wr.top - wrap.clientHeight / 2 + rr.height / 2
    })
    return () => cancelAnimationFrame(id)
  }, [visibleRows, chain])

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>
  if (loading && !chain) return <div className="panel-empty">옵션 체인 불러오는 중…</div>
  if (error && !chain)
    return (
      <div className="panel-empty">
        옵션 데이터 없음
        <br />
        <span style={{ fontSize: 12 }}>
          미국 주식·ETF만 옵션이 제공됩니다. ({symbol}: {error})
        </span>
      </div>
    )
  if (!chain) return null

  return (
    <div className="opt">
      <div className="opt-head">
        <div className="opt-underlying">
          <span className="opt-sym">{chain.symbol}</span>
          <span className="opt-price">{fmtN(chain.price)} {chain.currency}</span>
        </div>
        <label className="symbol-select">
          <span>만기</span>
          <select value={exp ?? ''} onChange={(e) => setExp(Number(e.target.value))}>
            {chain.expirationDates.map((d) => {
              const { date, days } = expLabel(d)
              return (
                <option key={d} value={d}>
                  {date} (D-{days})
                </option>
              )
            })}
          </select>
        </label>
        {loading && <span className="opt-loading">갱신 중…</span>}
      </div>

      <div className="opt-legend">
        <span className="opt-side-label call">콜 (CALL)</span>
        <span className="opt-strike-label">행사가</span>
        <span className="opt-side-label put">풋 (PUT)</span>
      </div>

      <div className="opt-table-wrap" ref={wrapRef}>
        <table className="opt-table">
          <thead>
            <tr>
              <th>IV</th>
              <th>거래량</th>
              <th>미결제</th>
              <th>매수</th>
              <th>매도</th>
              <th className="opt-c-last">종가</th>
              <th className="opt-strike-col">행사가</th>
              <th className="opt-p-last">종가</th>
              <th>매수</th>
              <th>매도</th>
              <th>미결제</th>
              <th>거래량</th>
              <th>IV</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, i) => {
              const c = row.call
              const p = row.put
              const isAtm = rows[atmIdx]?.strike === row.strike
              return (
                <tr
                  key={row.strike}
                  className={isAtm ? 'opt-atm' : ''}
                  ref={isAtm ? atmRef : null}
                >
                  <td className={c?.inTheMoney ? 'itm' : ''}>{fmtIV(c?.impliedVolatility)}</td>
                  <td className={c?.inTheMoney ? 'itm' : ''}>{fmtInt(c?.volume)}</td>
                  <td className={c?.inTheMoney ? 'itm' : ''}>{fmtInt(c?.openInterest)}</td>
                  <td className={c?.inTheMoney ? 'itm' : ''}>{fmtN(c?.bid)}</td>
                  <td className={c?.inTheMoney ? 'itm' : ''}>{fmtN(c?.ask)}</td>
                  <td className={`opt-c-last ${c?.inTheMoney ? 'itm' : ''}`}>{fmtN(c?.lastPrice)}</td>
                  <td className="opt-strike-col">{fmtN(row.strike)}</td>
                  <td className={`opt-p-last ${p?.inTheMoney ? 'itm' : ''}`}>{fmtN(p?.lastPrice)}</td>
                  <td className={p?.inTheMoney ? 'itm' : ''}>{fmtN(p?.bid)}</td>
                  <td className={p?.inTheMoney ? 'itm' : ''}>{fmtN(p?.ask)}</td>
                  <td className={p?.inTheMoney ? 'itm' : ''}>{fmtInt(p?.openInterest)}</td>
                  <td className={p?.inTheMoney ? 'itm' : ''}>{fmtInt(p?.volume)}</td>
                  <td className={p?.inTheMoney ? 'itm' : ''}>{fmtIV(p?.impliedVolatility)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {!showAll && rows.length > visibleRows.length && (
        <button className="sec-more" onClick={() => setShowAll(true)}>
          전체 행사가 보기 ({visibleRows.length}/{rows.length})
        </button>
      )}

      <p className="opt-note">
        출처: Yahoo Finance (지연 가능). IV=내재변동성, 미결제=미결제약정(OI). 음영은 내가격(ITM), 강조행은 ATM(현재가 근접).
      </p>
    </div>
  )
}
