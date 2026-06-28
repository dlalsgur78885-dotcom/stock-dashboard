import { formatPrice } from '../api/yahoo'

/** 관심종목 목록. 클릭 시 차트로 선택, X 버튼으로 제거. */
export default function Watchlist({ quotes, loading, selected, onSelect, onRemove }) {
  if (loading && quotes.length === 0) {
    return <div className="panel-empty">시세 불러오는 중…</div>
  }
  if (quotes.length === 0) {
    return (
      <div className="panel-empty">
        관심종목이 없습니다.<br />위에서 종목을 검색해 추가하세요.
      </div>
    )
  }

  return (
    <ul className="watchlist">
      {quotes.map((q) => {
        const up = (q.changePct ?? 0) >= 0
        return (
          <li
            key={q.symbol}
            className={`watch-item ${selected === q.symbol ? 'active' : ''}`}
            onClick={() => onSelect(q.symbol)}
          >
            <div className="wi-main">
              <span className="wi-symbol">{q.symbol}</span>
              <span className="wi-exch">{q.exchangeName}</span>
            </div>
            <div className="wi-price">
              <span>{formatPrice(q.price, q.currency)}</span>
              <span className={`wi-change ${up ? 'up' : 'down'}`}>
                {up ? '▲' : '▼'} {q.changePct != null ? Math.abs(q.changePct).toFixed(2) : '0.00'}%
              </span>
            </div>
            <button
              className="wi-remove"
              title="제거"
              onClick={(e) => {
                e.stopPropagation()
                onRemove(q.symbol)
              }}
            >
              ×
            </button>
          </li>
        )
      })}
    </ul>
  )
}
