import { useState, useEffect, useCallback } from 'react'
import { MACRO_GROUPS, ALL_MACRO_ITEMS, fetchMacroSnapshot } from '../api/macro'
import MarketSignals from './MarketSignals'
import { Tile, ChartModal, relativeTime } from './MarketTiles'

const REFRESH_MS = 60_000 // 1분마다 갱신

export default function Macro() {
  const [snapshot, setSnapshot] = useState({})
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [chartItem, setChartItem] = useState(null) // 차트 모달로 띄울 지표

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const snap = await fetchMacroSnapshot(ALL_MACRO_ITEMS)
      setSnapshot(snap)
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
  const total = ALL_MACRO_ITEMS.length

  return (
    <div className="macro">
      {/* 판단형 거시지표 (밸류에이션·경기·심리) */}
      <MarketSignals />

      <div className="mc-bar">
        <div className="mc-bar-left">
          <span className="mc-src">실데이터 · Yahoo Finance</span>
          <span className="mc-delay">지연될 수 있음 (최대 약 15분)</span>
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

      {MACRO_GROUPS.map((g) => (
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
        비로그인 상태에서도 볼 수 있는 일반 시장 정보입니다. 값이 없으면 “데이터 없음”으로 표시하며 추정치로 채우지 않습니다. 타일을 클릭하면 차트가 열립니다.
      </p>

      {chartItem && <ChartModal item={chartItem} onClose={() => setChartItem(null)} />}
    </div>
  )
}
