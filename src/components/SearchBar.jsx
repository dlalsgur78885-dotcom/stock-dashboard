import { useState, useEffect, useRef } from 'react'
import { searchSymbols } from '../api/yahoo'

/** 종목 검색창. 결과 항목 클릭 시 onSelect(종목)를 호출한다. */
export default function SearchBar({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const boxRef = useRef(null)

  // 디바운스 검색
  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      return
    }
    setLoading(true)
    const id = setTimeout(async () => {
      try {
        const r = await searchSymbols(query)
        setResults(r)
        setOpen(true)
      } catch {
        setResults([])
      } finally {
        setLoading(false)
      }
    }, 300)
    return () => clearTimeout(id)
  }, [query])

  // 바깥 클릭 시 닫기
  useEffect(() => {
    function handler(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  function pick(item) {
    onSelect(item)
    setQuery('')
    setResults([])
    setOpen(false)
  }

  return (
    <div className="search" ref={boxRef}>
      <input
        className="search-input"
        type="text"
        placeholder="종목 검색  (예: 삼성전자, AAPL, 005930.KS)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
      />
      {loading && <span className="search-spinner">…</span>}
      {open && results.length > 0 && (
        <ul className="search-results">
          {results.map((r) => (
            <li key={r.symbol} onClick={() => pick(r)}>
              <span className="sr-symbol">{r.symbol}</span>
              <span className="sr-name">{r.name}</span>
              <span className="sr-exch">{r.exchange}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
