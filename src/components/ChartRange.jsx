// 모달 라인차트(FRED 신호·금리)에서 공유하는 기간 토글.
// 받아둔 시계열을 클라이언트에서 잘라 보여주므로 재요청이 없다.

export const RANGES = [
  { key: '1y', label: '1년', years: 1 },
  { key: '5y', label: '5년', years: 5 },
  { key: 'all', label: '전체', years: null },
]

/** 선택 기간의 시작일(YYYY-MM-DD). 'all'이면 모든 날짜를 통과시키는 최소값. */
export function rangeStart(key) {
  const r = RANGES.find((x) => x.key === key)
  if (!r || r.years == null) return '0000-00-00'
  const d = new Date()
  d.setFullYear(d.getFullYear() - r.years)
  return d.toISOString().slice(0, 10)
}

/** [{date}] 시계열을 선택 기간으로 자른다(날짜 문자열 비교). */
export function sliceByRange(points, key) {
  if (!points) return []
  if (key === 'all') return points
  const s = rangeStart(key)
  return points.filter((p) => p.date >= s)
}

export function RangeToggle({ value, onChange }) {
  return (
    <div className="chart-range">
      {RANGES.map((r) => (
        <button key={r.key} className={value === r.key ? 'active' : ''} onClick={() => onChange(r.key)}>
          {r.label}
        </button>
      ))}
    </div>
  )
}
