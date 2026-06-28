import { useState, useEffect, useCallback } from 'react'
import { fetchCompanyFilings, getKey, setKey, stockCodeFromSymbol } from '../api/dart'

function KeyForm({ onSaved, current }) {
  const [val, setVal] = useState(current || '')
  return (
    <div className="dart-keyform">
      <div className="dart-key-title">DART API 키 입력</div>
      <p className="dart-key-desc">
        한국 공시(DART)는 무료 API 키가 필요합니다.{' '}
        <a href="https://opendart.fss.or.kr/" target="_blank" rel="noreferrer">
          opendart.fss.or.kr ↗
        </a>{' '}
        에서 인증키를 발급받아 붙여넣으세요. 키는 이 브라우저에만 저장됩니다.
      </p>
      <div className="dart-key-row">
        <input
          className="search-input"
          type="text"
          placeholder="발급받은 40자리 인증키"
          value={val}
          onChange={(e) => setVal(e.target.value)}
        />
        <button className="ind-btn" disabled={!val.trim()} onClick={() => onSaved(val.trim())}>
          저장
        </button>
      </div>
    </div>
  )
}

export default function DartFilings({ symbol }) {
  const [key, setKeyState] = useState(getKey())
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null) // { code, message }

  const load = useCallback(() => {
    if (!key || !symbol) return
    let alive = true
    setLoading(true)
    setError(null)
    setData(null)
    fetchCompanyFilings(symbol, key)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError({ code: e.code, message: e.message || String(e) }))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [key, symbol])

  useEffect(() => {
    const cleanup = load()
    return cleanup
  }, [load])

  function saveKey(k) {
    setKey(k)
    setKeyState(k)
  }

  // 키 없음 → 입력 폼
  if (!key) return <KeyForm onSaved={saveKey} current="" />

  if (!symbol) return <div className="panel-empty">종목을 선택하세요.</div>

  // 한국 종목 아님
  if (!stockCodeFromSymbol(symbol)) {
    return (
      <div className="panel-empty">
        DART 공시는 <b>한국 상장 종목</b>만 지원합니다 (예: 005930.KS).
        <br />
        <span style={{ fontSize: 12 }}>미국 종목은 SEC 공시 탭을 이용하세요.</span>
      </div>
    )
  }

  if (loading) return <div className="panel-empty">DART 공시 불러오는 중… (최초 1회 기업코드 로드)</div>

  if (error) {
    const keyIssue = ['010', '011', '012', '020'].includes(error.code)
    return (
      <div className="dart">
        <div className="panel-empty">
          {error.code === 'NOT_FOUND' ? 'DART에서 이 종목을 찾을 수 없습니다.' : `조회 실패: ${error.message}`}
        </div>
        {keyIssue && <KeyForm onSaved={saveKey} current={key} />}
        {!keyIssue && (
          <div className="dart-key-row" style={{ justifyContent: 'center' }}>
            <button className="ind-btn" onClick={() => saveKey('')}>
              API 키 변경
            </button>
          </div>
        )}
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="dart sec">
      <div className="sec-head">
        <div>
          <div className="sec-name">{data.corpName}</div>
          <div className="sec-meta">
            <span className="sec-tag">{symbol}</span>
            <span className="sec-tag subtle">corp_code {data.corpCode}</span>
          </div>
        </div>
        <div className="dart-head-actions">
          <a
            className="sec-edgar-link"
            href={`https://dart.fss.or.kr/dsab007/main.do`}
            target="_blank"
            rel="noreferrer"
          >
            DART에서 보기 ↗
          </a>
          <button className="dart-key-change" onClick={() => saveKey('')} title="API 키 변경">
            키 변경
          </button>
        </div>
      </div>

      {data.filings.length === 0 ? (
        <div className="panel-empty">최근 1년 공시가 없습니다.</div>
      ) : (
        <table className="sec-table">
          <thead>
            <tr>
              <th>접수일</th>
              <th>보고서명</th>
              <th>제출인</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.filings.map((f) => (
              <tr key={f.id}>
                <td className="sec-date">{f.date}</td>
                <td className="sec-desc">
                  {f.report}
                  {f.remark && <span className="dart-rm"> · {f.remark}</span>}
                </td>
                <td className="sec-report">{f.filer}</td>
                <td className="sec-open">
                  <a href={f.docUrl} target="_blank" rel="noreferrer">
                    원문 ↗
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="sec-note">출처: DART(금융감독원 전자공시). 최근 1년 공시. 원문은 dart.fss.or.kr에서 열립니다.</p>
    </div>
  )
}
