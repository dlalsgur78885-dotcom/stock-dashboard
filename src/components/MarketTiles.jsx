import { useEffect, lazy, Suspense } from 'react'
import { formatValue } from '../api/macro'

// 차트는 타일 클릭 시에만 필요 → lazy 로드로 랜딩 번들에서 제외
const StockChart = lazy(() => import('./StockChart')) // Yahoo 캔들차트(지수·환율·원자재…)
const FredRateChart = lazy(() => import('./FredRateChart')) // FRED 라인차트(국채금리)

/** 종가 시리즈로 그리는 초소형 스파크라인 */
export function Sparkline({ series, up }) {
  if (!series || series.length < 2) return <div className="mc-spark mc-spark-empty" />
  const ys = series.map((p) => p.price)
  const min = Math.min(...ys)
  const max = Math.max(...ys)
  const span = max - min || 1
  const W = 88
  const H = 28
  const pts = series
    .map((p, i) => {
      const x = (i / (series.length - 1)) * W
      const y = H - ((p.price - min) / span) * H
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg className="mc-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} preserveAspectRatio="none">
      <polyline
        points={pts}
        fill="none"
        stroke={up ? '#27a644' : '#eb5757'}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function relativeTime(ms) {
  if (!ms) return null
  const diff = Date.now() - ms
  const m = Math.floor(diff / 60000)
  if (m < 1) return '방금 전'
  if (m < 60) return `${m}분 전`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}시간 전`
  return `${Math.floor(h / 24)}일 전`
}

/** 시장 타일 (지수/금리/환율/원자재/선물 공용). 클릭 시 onOpen(item). */
export function Tile({ item, entry, loading, onOpen }) {
  const open = () => onOpen(item)

  // 첫 로딩 중(스냅샷 미수신)
  if (!entry) {
    return (
      <div className="mc-tile mc-clickable" onClick={open} title="차트 보기">
        <div className="mc-tile-head">
          <span className="mc-label">{item.label}</span>
          <span className="mc-sym">{item.symbol}</span>
        </div>
        <div className="mc-novalue muted">{loading ? '불러오는 중…' : '데이터 없음'}</div>
      </div>
    )
  }

  // 조회 실패 — 추정치로 채우지 않고 명확히 표기 (차트는 일별 데이터라 열릴 수 있음)
  if (entry.status === 'error') {
    return (
      <div className="mc-tile error mc-clickable" onClick={open} title="차트 보기">
        <div className="mc-tile-head">
          <span className="mc-label">{item.label}</span>
          <span className="mc-sym">{item.symbol}</span>
        </div>
        <div className="mc-novalue">데이터 없음</div>
      </div>
    )
  }

  const d = entry.data
  const up = (d.change ?? 0) >= 0
  const deltaText =
    item.kind === 'rate'
      ? `${Math.abs(d.change ?? 0).toFixed(3)}`
      : `${Math.abs(d.changePct ?? 0).toFixed(2)}%`

  return (
    <div className="mc-tile mc-clickable" onClick={open} title="차트 보기">
      <div className="mc-tile-head">
        <span className="mc-label">{item.label}</span>
        <span className="mc-sym">{item.symbol}</span>
      </div>
      <div className="mc-tile-body">
        <div className="mc-value">{formatValue(d.price, item.kind)}</div>
        <Sparkline series={d.series} up={up} />
      </div>
      <div className="mc-tile-foot">
        <span className={`mc-change ${up ? 'up' : 'down'}`}>
          {up ? '▲' : '▼'} {deltaText}
          {item.kind === 'rate' && <span className="mc-unit">p</span>}
        </span>
        {d.marketTime && <span className="mc-time">{relativeTime(d.marketTime)}</span>}
      </div>
    </div>
  )
}

/** 타일 클릭 시 뜨는 차트 모달 (StockChart 재사용) */
export function ChartModal({ item, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="mc-modal-backdrop" onClick={onClose}>
      <div className="mc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mc-modal-head">
          <div className="mc-modal-title">
            <span className="mc-modal-name">{item.label}</span>
            <span className="mc-modal-sym">{item.symbol}</span>
          </div>
          <button className="mc-modal-close" onClick={onClose} title="닫기 (Esc)">
            ×
          </button>
        </div>
        <div className="mc-modal-body">
          <Suspense fallback={<div className="panel-empty">차트 불러오는 중…</div>}>
            {item.fred ? (
              <FredRateChart fredId={item.fred} label={item.label} />
            ) : (
              <StockChart symbol={item.symbol} />
            )}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
