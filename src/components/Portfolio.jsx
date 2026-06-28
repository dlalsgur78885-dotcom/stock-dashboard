import { useState } from 'react'
import { formatPrice } from '../api/yahoo'

/**
 * 보유 종목 관리 + 평가손익 계산.
 * holdings: [{ symbol, shares, avgCost }]
 * quotes: 현재가 맵 (관심종목 시세 재사용 + 포트폴리오 전용 종목 포함)
 */
export default function Portfolio({ holdings, quotesMap, onAdd, onRemove }) {
  const [symbol, setSymbol] = useState('')
  const [shares, setShares] = useState('')
  const [avgCost, setAvgCost] = useState('')

  function submit(e) {
    e.preventDefault()
    const s = symbol.trim().toUpperCase()
    const sh = parseFloat(shares)
    const ac = parseFloat(avgCost)
    if (!s || !(sh > 0) || !(ac >= 0)) return
    onAdd({ symbol: s, shares: sh, avgCost: ac })
    setSymbol('')
    setShares('')
    setAvgCost('')
  }

  // 통화별 합계 (한국·미국 혼재 시 통화별로 분리 집계)
  const totals = {}
  const rows = holdings.map((h) => {
    const q = quotesMap[h.symbol]
    const cur = q?.currency || ''
    const price = q?.price ?? null
    const marketVal = price != null ? price * h.shares : null
    const costVal = h.avgCost * h.shares
    const pnl = marketVal != null ? marketVal - costVal : null
    const pnlPct = marketVal != null && costVal ? (pnl / costVal) * 100 : null

    if (cur) {
      totals[cur] = totals[cur] || { cost: 0, market: 0 }
      totals[cur].cost += costVal
      if (marketVal != null) totals[cur].market += marketVal
    }
    return { ...h, currency: cur, price, marketVal, costVal, pnl, pnlPct }
  })

  return (
    <div className="portfolio">
      <form className="pf-form" onSubmit={submit}>
        <input
          placeholder="심볼 (AAPL / 005930.KS)"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
        />
        <input
          type="number"
          step="any"
          placeholder="수량"
          value={shares}
          onChange={(e) => setShares(e.target.value)}
        />
        <input
          type="number"
          step="any"
          placeholder="평균단가"
          value={avgCost}
          onChange={(e) => setAvgCost(e.target.value)}
        />
        <button type="submit">추가</button>
      </form>

      {rows.length === 0 ? (
        <div className="panel-empty">보유 종목을 추가하세요.</div>
      ) : (
        <table className="pf-table">
          <thead>
            <tr>
              <th>종목</th>
              <th>수량</th>
              <th>평단</th>
              <th>현재가</th>
              <th>평가액</th>
              <th>손익</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const up = (r.pnl ?? 0) >= 0
              return (
                <tr key={r.symbol}>
                  <td className="pf-sym">{r.symbol}</td>
                  <td>{r.shares}</td>
                  <td>{formatPrice(r.avgCost, r.currency)}</td>
                  <td>{r.price != null ? formatPrice(r.price, r.currency) : '…'}</td>
                  <td>{r.marketVal != null ? formatPrice(r.marketVal, r.currency) : '…'}</td>
                  <td className={up ? 'up' : 'down'}>
                    {r.pnl != null ? (
                      <>
                        {up ? '+' : '−'}
                        {formatPrice(Math.abs(r.pnl), r.currency)}
                        <span className="pf-pct">
                          {' '}
                          ({r.pnlPct >= 0 ? '+' : ''}
                          {r.pnlPct?.toFixed(2)}%)
                        </span>
                      </>
                    ) : (
                      '…'
                    )}
                  </td>
                  <td>
                    <button className="wi-remove" onClick={() => onRemove(r.symbol)}>
                      ×
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            {Object.entries(totals).map(([cur, t]) => {
              const pnl = t.market - t.cost
              const up = pnl >= 0
              const pct = t.cost ? (pnl / t.cost) * 100 : 0
              return (
                <tr key={cur}>
                  <td colSpan={4} className="pf-total-label">
                    합계 ({cur})
                  </td>
                  <td>{formatPrice(t.market, cur)}</td>
                  <td className={up ? 'up' : 'down'} colSpan={2}>
                    {up ? '+' : '−'}
                    {formatPrice(Math.abs(pnl), cur)} ({pct >= 0 ? '+' : ''}
                    {pct.toFixed(2)}%)
                  </td>
                </tr>
              )
            })}
          </tfoot>
        </table>
      )}
    </div>
  )
}
