import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import SearchBar from './components/SearchBar'
import { fetchQuotes } from './api/yahoo'
import { useLocalStorage } from './hooks/useLocalStorage'

// 탭 컴포넌트는 지연 로딩(코드 스플리팅)으로 초기 번들을 가볍게 한다.
// recharts/lightweight-charts 같은 무거운 라이브러리는 해당 탭을 열 때만 로드된다.
const Watchlist = lazy(() => import('./components/Watchlist'))
const StockChart = lazy(() => import('./components/StockChart'))
const Fundamentals = lazy(() => import('./components/Fundamentals'))
const Earnings = lazy(() => import('./components/Earnings'))
const SecFilings = lazy(() => import('./components/SecFilings'))
const News = lazy(() => import('./components/News'))
const Options = lazy(() => import('./components/Options'))
const Etf = lazy(() => import('./components/Etf'))
const Macro = lazy(() => import('./components/Macro'))
const Futures = lazy(() => import('./components/Futures'))
const OilReserves = lazy(() => import('./components/OilReserves'))
const Portfolio = lazy(() => import('./components/Portfolio'))
const DartFilings = lazy(() => import('./components/DartFilings'))
const Reference = lazy(() => import('./components/Reference'))

const REFRESH_MS = 30_000 // 30초마다 시세 갱신

// 2단 네비게이션: 상위 그룹 → 하위 서브탭.
// scoped:true 그룹(종목)은 종목 선택 툴바를 그룹 레벨에 한 번만 둔다(서브탭마다 반복 X).
const GROUPS = [
  {
    id: 'market',
    label: '시장',
    tabs: [
      { id: 'macro', label: '거시적분석' },
      { id: 'futures', label: '선물' },
      { id: 'oil', label: '비축유' },
    ],
  },
  {
    id: 'symbol',
    label: '종목',
    scoped: true,
    tabs: [
      { id: 'chart', label: '차트' },
      { id: 'fundamental', label: '기본적분석·실적' },
      { id: 'options', label: '옵션' },
      { id: 'etf', label: 'ETF' },
      { id: 'filings', label: '공시' }, // SEC(미국)+DART(한국) 통합 — 종목 국적 자동
      { id: 'news', label: '뉴스' },
    ],
  },
  {
    id: 'assets',
    label: '내 자산',
    tabs: [
      { id: 'watch', label: '관심종목' },
      { id: 'portfolio', label: '포트폴리오' },
    ],
  },
  {
    id: 'ref',
    label: '참고',
    tabs: [{ id: 'reference', label: '참고' }],
  },
]
// tabId → 소속 그룹 역인덱스
const TAB_GROUP = {}
for (const g of GROUPS) for (const t of g.tabs) TAB_GROUP[t.id] = g

// 한국 종목(.KS 코스피 / .KQ 코스닥)이면 DART, 아니면 SEC
const isKoreanSymbol = (s) => /\.(KS|KQ)$/i.test(s || '')

export default function App() {
  const [watchlist, setWatchlist] = useLocalStorage('sd_watchlist', [
    '005930.KS', // 삼성전자
    'AAPL',
    'NVDA',
  ])
  const [holdings, setHoldings] = useLocalStorage('sd_holdings', [])
  const [selected, setSelected] = useLocalStorage('sd_selected', watchlist[0] || null)
  const [tab, setTab] = useLocalStorage('sd_tab', 'macro') // 마지막 본 서브탭 기억
  const [groupMem, setGroupMem] = useLocalStorage('sd_group_mem', {}) // 그룹별 마지막 서브탭

  // 구버전 탭 마이그레이션: 실적 통합, 공시(SEC/DART) 통합
  useEffect(() => {
    if (tab === 'earnings') setTab('fundamental')
    else if (tab === 'sec' || tab === 'dart') setTab('filings')
  }, [tab, setTab])

  const activeGroup = TAB_GROUP[tab] || GROUPS[0]

  const [quotes, setQuotes] = useState([])
  const [loading, setLoading] = useState(false)

  // 시세를 조회할 전체 심볼 = 관심종목 ∪ 보유종목
  const allSymbols = useMemo(() => {
    const set = new Set([...watchlist, ...holdings.map((h) => h.symbol)])
    return [...set]
  }, [watchlist, holdings])

  const load = useCallback(async () => {
    if (allSymbols.length === 0) {
      setQuotes([])
      return
    }
    setLoading(true)
    try {
      const q = await fetchQuotes(allSymbols)
      setQuotes(q)
    } finally {
      setLoading(false)
    }
  }, [allSymbols])

  // 최초 + 심볼 변경 시 + 주기적 갱신
  useEffect(() => {
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  const quotesMap = useMemo(() => {
    const m = {}
    for (const q of quotes) m[q.symbol] = q
    return m
  }, [quotes])

  const watchQuotes = useMemo(
    () => watchlist.map((s) => quotesMap[s]).filter(Boolean),
    [watchlist, quotesMap]
  )

  // 그룹 헤더 클릭 → 그 그룹에서 마지막 본 서브탭(없으면 첫 탭)으로
  function selectGroup(g) {
    const remembered = groupMem[g.id]
    const target = remembered && g.tabs.some((t) => t.id === remembered) ? remembered : g.tabs[0].id
    setTab(target)
  }
  // 서브탭 클릭 → 활성 탭 변경 + 그룹별 마지막 탭 기억
  function selectSub(gid, tid) {
    setTab(tid)
    setGroupMem({ ...groupMem, [gid]: tid })
  }

  function addToWatchlist(item) {
    const sym = item.symbol
    if (!watchlist.includes(sym)) setWatchlist([...watchlist, sym])
    setSelected(sym)
    selectSub('symbol', 'chart') // 검색해서 추가하면 바로 차트로
  }

  function removeFromWatchlist(sym) {
    setWatchlist(watchlist.filter((s) => s !== sym))
    if (selected === sym) setSelected(watchlist.find((s) => s !== sym) || null)
  }

  // 관심종목에서 종목 클릭 → 선택 후 차트로 이동
  function pickAndShowChart(sym) {
    setSelected(sym)
    selectSub('symbol', 'chart')
  }

  function addHolding(h) {
    const existing = holdings.find((x) => x.symbol === h.symbol)
    if (existing) {
      const totalShares = existing.shares + h.shares
      const avg = (existing.avgCost * existing.shares + h.avgCost * h.shares) / totalShares
      setHoldings(
        holdings.map((x) =>
          x.symbol === h.symbol ? { symbol: h.symbol, shares: totalShares, avgCost: avg } : x
        )
      )
    } else {
      setHoldings([...holdings, h])
    }
  }

  function removeHolding(sym) {
    setHoldings(holdings.filter((h) => h.symbol !== sym))
  }

  const counts = { watch: watchlist.length, portfolio: holdings.length }

  return (
    <div className="app">
      <header className="topbar">
        <h1>주식 대시보드</h1>
        <SearchBar onSelect={addToWatchlist} />
      </header>

      {/* 상위 그룹 탭 */}
      <nav className="groups">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            className={`group-tab ${activeGroup.id === g.id ? 'active' : ''}`}
            onClick={() => selectGroup(g)}
          >
            {g.label}
          </button>
        ))}
        <button className="refresh groups-refresh" onClick={load} title="시세 새로고침">
          ⟳
        </button>
      </nav>

      {/* 하위 서브탭 (그룹에 탭이 2개 이상일 때만) */}
      {activeGroup.tabs.length > 1 && (
        <nav className="subtabs">
          {activeGroup.tabs.map((t) => (
            <button
              key={t.id}
              className={`subtab ${tab === t.id ? 'active' : ''}`}
              onClick={() => selectSub(activeGroup.id, t.id)}
            >
              {t.label}
              {counts[t.id] != null && counts[t.id] > 0 && (
                <span className="tab-badge">{counts[t.id]}</span>
              )}
            </button>
          ))}
        </nav>
      )}

      <Suspense fallback={<div className="panel panel-empty">불러오는 중…</div>}>
        {/* ===== 시장 그룹 ===== */}
        {tab === 'macro' && (
          <section className="panel">
            <Macro />
          </section>
        )}
        {tab === 'futures' && (
          <section className="panel">
            <Futures />
          </section>
        )}
        {tab === 'oil' && (
          <section className="panel">
            <OilReserves />
          </section>
        )}

        {/* ===== 종목 그룹 — 종목 선택 툴바를 그룹 레벨에 한 번만 ===== */}
        {activeGroup.id === 'symbol' && (
          <section className="panel">
            <SymbolToolbar
              selected={selected}
              setSelected={setSelected}
              watchlist={watchlist}
              quotesMap={quotesMap}
            />
            {tab === 'chart' && <StockChart symbol={selected} />}
            {tab === 'fundamental' && (
              <>
                <Fundamentals symbol={selected} />
                <div className="tab-divider">
                  <span>실적</span>
                </div>
                <Earnings symbol={selected} />
              </>
            )}
            {tab === 'options' && <Options symbol={selected} />}
            {tab === 'etf' && <Etf symbol={selected} />}
            {tab === 'filings' &&
              (isKoreanSymbol(selected) ? (
                <DartFilings symbol={selected} />
              ) : (
                <SecFilings symbol={selected} />
              ))}
            {tab === 'news' && <News symbol={selected} />}
          </section>
        )}

        {/* ===== 내 자산 그룹 ===== */}
        {tab === 'watch' && (
          <section className="panel">
            <div className="panel-title">관심종목</div>
            <Watchlist
              quotes={watchQuotes}
              loading={loading}
              selected={selected}
              onSelect={pickAndShowChart}
              onRemove={removeFromWatchlist}
            />
          </section>
        )}
        {tab === 'portfolio' && (
          <section className="panel">
            <div className="panel-title">포트폴리오</div>
            <Portfolio
              holdings={holdings}
              quotesMap={quotesMap}
              onAdd={addHolding}
              onRemove={removeHolding}
            />
          </section>
        )}

        {/* ===== 참고 ===== */}
        {tab === 'reference' && (
          <section className="panel">
            <Reference />
          </section>
        )}
      </Suspense>

      <footer className="footer">
        데이터: Yahoo Finance · 30초마다 자동 갱신 · 관심종목/포트폴리오는 브라우저에 저장됩니다
      </footer>
    </div>
  )
}

/** 종목 그룹에서 공통으로 쓰는 종목 선택 툴바 */
function SymbolToolbar({ selected, setSelected, watchlist, quotesMap }) {
  return (
    <div className="chart-toolbar">
      <label className="symbol-select">
        <span>종목</span>
        <select
          value={selected || ''}
          onChange={(e) => setSelected(e.target.value)}
          disabled={watchlist.length === 0}
        >
          {watchlist.length === 0 && <option value="">관심종목 없음</option>}
          {watchlist.map((s) => {
            const q = quotesMap[s]
            return (
              <option key={s} value={s}>
                {s}
                {q?.exchangeName ? ` · ${q.exchangeName}` : ''}
              </option>
            )
          })}
        </select>
      </label>
      {watchlist.length === 0 && (
        <span className="toolbar-hint">위 검색창에서 종목을 추가하세요.</span>
      )}
    </div>
  )
}
