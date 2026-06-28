import { useState, useEffect, useCallback } from 'react'
import { FUTURES_GROUPS, ALL_FUTURES_SYMBOLS, fetchMacroSnapshot } from '../api/macro'
import { Tile, ChartModal, relativeTime } from './MarketTiles'

const REFRESH_MS = 30_000 // 선물은 빠르게 움직이므로 30초마다 갱신

export default function Futures() {
  const [snapshot, setSnapshot] = useState({})
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [chartItem, setChartItem] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSnapshot(await fetchMacroSnapshot(ALL_FUTURES_SYMBOLS))
      setUpdatedAt(Date.now())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  const entries = Object.values(snapshot)
  const okCount = entries.filter((e) => e?.status === 'ok').length
  const total = ALL_FUTURES_SYMBOLS.length

  return (
    <div className="macro">
      <div className="mc-bar">
        <div className="mc-bar-left">
          <span className="mc-src">선물 · Yahoo Finance</span>
          <span className="mc-delay">거의 24시간 거래 · 전일 정산가 대비 등락 · 지연될 수 있음</span>
        </div>
        <div className="mc-bar-right">
          {updatedAt && (
            <span className="mc-updated">
              {relativeTime(updatedAt)} 갱신 · {okCount}/{total}
            </span>
          )}
          <button className="refresh" onClick={load} disabled={loading} title="새로고침">
            ⟳
          </button>
        </div>
      </div>

      {FUTURES_GROUPS.map((g) => (
        <div key={g.key} className="mc-group">
          <div className="mc-group-title">{g.title}</div>
          <div className="mc-grid">
            {g.items.map((it) => (
              <Tile
                key={it.symbol}
                item={it}
                entry={snapshot[it.symbol]}
                loading={loading}
                onOpen={setChartItem}
              />
            ))}
          </div>
        </div>
      ))}

      <p className="mc-note">
        선물 등락은 <b>전일 정산가(settle)</b> 대비입니다. 지수선물은 야간·프리마켓 방향을, 국채선물은 금리 방향을 가늠하는 데 유용합니다. 타일을 클릭하면 차트가 열립니다.
      </p>

      {chartItem && <ChartModal item={chartItem} onClose={() => setChartItem(null)} />}
    </div>
  )
}
