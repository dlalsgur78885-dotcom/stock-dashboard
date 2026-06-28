import { useState, useEffect, useCallback } from 'react'
import { fetchSymbolNews, fetchMarketNews } from '../api/news'

function timeAgo(ms) {
  if (!ms) return ''
  const diff = Date.now() - ms
  const m = Math.floor(diff / 60000)
  if (m < 1) return '방금 전'
  if (m < 60) return `${m}분 전`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}시간 전`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d}일 전`
  return new Date(ms).toISOString().slice(0, 10)
}

export default function News({ symbol }) {
  const [mode, setMode] = useState('symbol') // 'symbol' | 'market'
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = mode === 'symbol' && symbol ? await fetchSymbolNews(symbol) : await fetchMarketNews()
      setItems(data)
    } catch (e) {
      setError(e.message || String(e))
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [mode, symbol])

  useEffect(() => {
    // 종목 모드인데 선택 종목이 없으면 시장 전반으로 자동 전환
    if (mode === 'symbol' && !symbol) {
      setMode('market')
      return
    }
    load()
  }, [load, mode, symbol])

  return (
    <div className="news">
      <div className="news-bar">
        <div className="news-tabs">
          <button
            className={`news-toggle ${mode === 'symbol' ? 'active' : ''}`}
            onClick={() => setMode('symbol')}
            disabled={!symbol}
            title={symbol ? '' : '종목을 먼저 선택하세요'}
          >
            종목 뉴스{symbol ? ` · ${symbol}` : ''}
          </button>
          <button
            className={`news-toggle ${mode === 'market' ? 'active' : ''}`}
            onClick={() => setMode('market')}
          >
            시장 전반
          </button>
        </div>
        <button className="refresh" onClick={load} disabled={loading} title="새로고침">
          ⟳
        </button>
      </div>

      {loading && items.length === 0 ? (
        <div className="panel-empty">뉴스 불러오는 중…</div>
      ) : error ? (
        <div className="panel-empty">뉴스 조회 실패: {error}</div>
      ) : items.length === 0 ? (
        <div className="panel-empty">
          관련 뉴스가 없습니다.
          {mode === 'symbol' && <br />}
          {mode === 'symbol' && <span style={{ fontSize: 12 }}>"시장 전반"을 눌러 일반 뉴스를 확인하세요.</span>}
        </div>
      ) : (
        <ul className="news-list">
          {items.map((n) => (
            <li key={n.id} className="news-item">
              <a className="news-link" href={n.link} target="_blank" rel="noreferrer">
                {n.thumbnail ? (
                  <img className="news-thumb" src={n.thumbnail} alt="" loading="lazy" />
                ) : (
                  <div className="news-thumb news-thumb-empty">📰</div>
                )}
                <div className="news-body">
                  <div className="news-title">{n.title}</div>
                  <div className="news-meta">
                    <span className="news-pub">{n.publisher}</span>
                    {n.time && <span className="news-time">· {timeAgo(n.time)}</span>}
                  </div>
                  {n.tickers.length > 0 && (
                    <div className="news-tickers">
                      {n.tickers.map((t) => (
                        <span key={t} className="news-ticker">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}

      <p className="sec-note">출처: Yahoo Finance (실데이터, API 키 불필요). 기사는 원 매체에서 열립니다.</p>
    </div>
  )
}
