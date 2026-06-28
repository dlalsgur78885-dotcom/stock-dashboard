import { OIL_RESERVES, OIL_RESERVES_SOURCE } from '../api/oil-reserves'

// 백만 배럴 → "413백만 (4.1억)" 식 표기
const fmtM = (m) => m.toLocaleString('en-US')
const fmtEok = (m) => `${(m / 100).toFixed(m >= 1000 ? 0 : 1)}억`

// 비축 성격별 막대 색(전략비축=강조, 육상저장/지역합계=중립)
const TYPE_COLOR = {
  '전략비축(SPR)': 'var(--primary-hover)',
  전략비축: 'var(--primary-hover)',
  정부보유: 'var(--primary-hover)',
  '지역 합계': 'var(--ink-tertiary)',
  '육상 저장': 'var(--ink-subtle)',
}

export default function OilReserves() {
  const rows = [...OIL_RESERVES].sort((a, b) => b.gov - a.gov)
  const max = Math.max(...rows.map((r) => r.gov))

  return (
    <div className="signals">
      <div className="mc-bar">
        <div className="mc-bar-left">
          <span className="mc-src">국가별 전략비축유 · {OIL_RESERVES_SOURCE.label}</span>
          <span className="mc-delay">정부보유 원유 비축(백만 배럴) 기준 정렬 · 기준 {OIL_RESERVES_SOURCE.asOf}</span>
        </div>
      </div>

      <div className="oil-list">
        {rows.map((r) => (
          <div key={r.code} className="oil-row">
            <div className="oil-head">
              <span className="oil-name">
                <span className="oil-flag">{r.flag}</span>
                {r.name}
                <span className="oil-type">{r.type}</span>
              </span>
              <span className="oil-val">
                {fmtM(r.gov)}<span className="oil-unit">백만 배럴</span>
                <span className="oil-eok">≈{fmtEok(r.gov)}</span>
                {r.total && <span className="oil-total">· 총 {fmtM(r.total)}백만</span>}
              </span>
            </div>
            <div className="oil-track">
              <div
                className="oil-fill"
                style={{ width: `${(r.gov / max) * 100}%`, background: TYPE_COLOR[r.type] || 'var(--primary-hover)' }}
              />
            </div>
            {r.note && <div className="oil-note">{r.note}</div>}
          </div>
        ))}
      </div>

      <p className="mc-note">
        전략비축유(SPR)는 공급 충격에 대비한 정부 보유 원유다. <strong>정부보유 비축량</strong> 기준으로 정렬했으며,
        사우디·이란·UAE의 ‘육상 저장’과 중국의 총량(상업재고 포함)은 성격이 달라 별도 표기했다.
        이 지표는 무료 실시간 API가 없어 EIA·IEA의 연간 추정치를 큐레이션한 값이다(미국 SPR만 EIA로 주간 갱신).
        최신 수치는{' '}
        <a href={OIL_RESERVES_SOURCE.url} target="_blank" rel="noreferrer">
          EIA 원문
        </a>
        에서 확인.
      </p>
    </div>
  )
}
