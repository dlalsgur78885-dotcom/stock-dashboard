import { useState, useEffect, useMemo } from 'react'
import { fetchFilings, formLabel, formCategory, FORM_FILTERS } from '../api/sec'

const PAGE = 40 // 한 번에 보여줄 행 수

export default function SecFilings({ symbol }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null) // { code, message }
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    if (!symbol) {
      setData(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    setData(null)
    setFilter('all')
    setLimit(PAGE)
    fetchFilings(symbol)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError({ code: e.code, message: e.message || String(e) }))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [symbol])

  const activeFilter = FORM_FILTERS.find((f) => f.key === filter) || FORM_FILTERS[0]
  const filtered = useMemo(() => {
    if (!data) return []
    return data.filings.filter((f) => activeFilter.match(f.form))
  }, [data, activeFilter])

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>
  if (loading) return <div className="panel-empty">SEC 공시 불러오는 중…</div>

  if (error) {
    if (error.code === 'UNSUPPORTED') {
      return (
        <div className="panel-empty">
          SEC 공시는 <b>미국 상장 종목</b>만 지원합니다.
          <br />한국 종목은 DART 공시 탭(예정)을 이용하세요.
        </div>
      )
    }
    if (error.code === 'NOT_FOUND') {
      return (
        <div className="panel-empty">
          SEC EDGAR에서 <b>{symbol}</b> 을(를) 찾을 수 없습니다.
          <br />미국 상장사가 아니거나 EDGAR 등록 티커가 다를 수 있습니다.
        </div>
      )
    }
    return <div className="panel-empty">공시 조회 실패: {error.message}</div>
  }

  if (!data) return null

  return (
    <div className="sec">
      <div className="sec-head">
        <div>
          <div className="sec-name">{data.name}</div>
          <div className="sec-meta">
            <span className="sec-tag">CIK {String(data.cik).padStart(10, '0')}</span>
            {data.tickers.map((t) => (
              <span key={t} className="sec-tag">
                {t}
              </span>
            ))}
            {data.exchanges.map((e) => (
              <span key={e} className="sec-tag subtle">
                {e}
              </span>
            ))}
            {data.sic && <span className="sec-tag subtle">{data.sic}</span>}
          </div>
        </div>
        <a
          className="sec-edgar-link"
          href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${String(
            data.cik
          ).padStart(10, '0')}&type=&dateb=&owner=include&count=40`}
          target="_blank"
          rel="noreferrer"
        >
          EDGAR에서 보기 ↗
        </a>
      </div>

      {/* 양식 필터 칩 */}
      <div className="sec-filters">
        {FORM_FILTERS.map((f) => {
          const count = data.filings.filter((x) => f.match(x.form)).length
          return (
            <button
              key={f.key}
              className={`sec-chip ${filter === f.key ? 'active' : ''}`}
              onClick={() => {
                setFilter(f.key)
                setLimit(PAGE)
              }}
              disabled={count === 0}
            >
              {f.label} <span className="sec-chip-count">{count}</span>
            </button>
          )
        })}
      </div>

      {/* 공시 테이블 */}
      {filtered.length === 0 ? (
        <div className="panel-empty">해당 분류의 공시가 없습니다.</div>
      ) : (
        <>
          <table className="sec-table">
            <thead>
              <tr>
                <th>제출일</th>
                <th>양식</th>
                <th>내용</th>
                <th>보고기간</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((f, i) => (
                <tr key={`${f.accession}-${i}`}>
                  <td className="sec-date">{f.filingDate}</td>
                  <td>
                    <span className={`sec-form ${formCategory(f.form)}`}>{f.form}</span>
                    {formLabel(f.form) && <span className="sec-form-ko">{formLabel(f.form)}</span>}
                  </td>
                  <td className="sec-desc">{f.description || '—'}</td>
                  <td className="sec-report">{f.reportDate || '—'}</td>
                  <td className="sec-open">
                    <a href={f.docUrl} target="_blank" rel="noreferrer">
                      원문 ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > limit && (
            <button className="sec-more" onClick={() => setLimit((n) => n + PAGE)}>
              더 보기 ({limit}/{filtered.length})
            </button>
          )}
        </>
      )}

      <p className="sec-note">
        출처: SEC EDGAR (실데이터, API 키 불필요). 최근 공시 최대 1,000건. 원문은 sec.gov에서 열립니다.
      </p>
    </div>
  )
}
