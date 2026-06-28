// SEC EDGAR 데이터 계층 (미국 공시).
// API 키 불필요. CORS·User-Agent 제약 때문에 개발 프록시('/sec-files','/sec-data')를 경유한다.
// 공시 원문 문서 자체는 sec.gov 링크로 새 탭에서 직접 열리므로 프록시가 필요 없다.

const FILES = '/sec-files'
const DATA = '/sec-data'

let tickerMapCache = null

/** 티커 → { cik, title } 매핑 로드 (1회 캐시) */
export async function loadTickerMap() {
  if (tickerMapCache) return tickerMapCache
  const res = await fetch(`${FILES}/company_tickers.json`)
  if (!res.ok) throw new Error(`티커 매핑 로드 실패 (${res.status})`)
  const data = await res.json()
  const map = {}
  for (const k in data) {
    const row = data[k]
    if (row && row.ticker) map[row.ticker.toUpperCase()] = { cik: row.cik_str, title: row.title }
  }
  tickerMapCache = map
  return map
}

/** 야후 심볼 → SEC 티커. 미국 종목만 지원(.KS/.KQ 등 한국·해외 접미사는 제외). */
export function usTickerFromSymbol(symbol) {
  if (!symbol) return null
  if (/\.[A-Z]{1,3}$/i.test(symbol)) return null // .KS .KQ .T .L 등 외국 거래소 접미사
  // 야후의 클래스주 표기(BRK-B)를 SEC 표기(BRK.B 또는 BRKB)와 맞추기 위해 후보를 만든다.
  return symbol.toUpperCase()
}

const padCik = (cik) => String(cik).padStart(10, '0')

class SecError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/**
 * 종목의 최근 공시 목록을 가져온다.
 * @throws {SecError} code: 'UNSUPPORTED'(미국 종목 아님) | 'NOT_FOUND'(EDGAR 미등록)
 */
export async function fetchFilings(symbol) {
  const ticker = usTickerFromSymbol(symbol)
  if (!ticker) throw new SecError('UNSUPPORTED', '미국 상장 종목이 아닙니다')

  const map = await loadTickerMap()
  // BRK-B → BRK-B / BRKB / BRK.B 순으로 후보 매칭
  const candidates = [ticker, ticker.replace(/-/g, ''), ticker.replace(/-/g, '.')]
  const key = candidates.find((c) => map[c])
  const hit = key ? map[key] : null
  if (!hit) throw new SecError('NOT_FOUND', 'SEC EDGAR에서 찾을 수 없는 종목입니다')

  const res = await fetch(`${DATA}/submissions/CIK${padCik(hit.cik)}.json`)
  if (!res.ok) throw new Error(`공시 조회 실패 (${res.status})`)
  const d = await res.json()

  const r = d.filings?.recent || {}
  const n = (r.form || []).length
  const cik = hit.cik
  const filings = []
  for (let i = 0; i < n; i++) {
    const accession = r.accessionNumber[i]
    const accNoDash = accession.replace(/-/g, '')
    const primaryDoc = r.primaryDocument?.[i]
    const docUrl = primaryDoc
      ? `https://www.sec.gov/Archives/edgar/data/${cik}/${accNoDash}/${primaryDoc}`
      : `https://www.sec.gov/Archives/edgar/data/${cik}/${accNoDash}/${accession}-index.htm`
    filings.push({
      form: r.form[i],
      filingDate: r.filingDate[i],
      reportDate: r.reportDate?.[i] || '',
      description: r.primaryDocDescription?.[i] || '',
      accession,
      docUrl,
    })
  }

  return {
    cik,
    name: d.name,
    tickers: d.tickers || [],
    exchanges: d.exchanges || [],
    sic: d.sicDescription || '',
    fiscalYearEnd: d.fiscalYearEnd || '',
    filings,
  }
}

// ---- 양식(Form) 한글 라벨 / 분류 ----
export const FORM_LABELS = {
  '10-K': '연차보고서',
  '10-K/A': '연차보고서(정정)',
  '10-Q': '분기보고서',
  '10-Q/A': '분기보고서(정정)',
  '8-K': '수시공시',
  '8-K/A': '수시공시(정정)',
  '20-F': '외국기업 연차',
  '40-F': '외국기업 연차',
  '6-K': '외국기업 수시',
  '3': '내부자 등록',
  '4': '내부자 거래',
  '5': '내부자 연간',
  'DEF 14A': '위임장(주총)',
  DEFA14A: '위임장 추가자료',
  'PRE 14A': '위임장(예비)',
  'S-1': '증권신고서(IPO)',
  'S-3': '증권신고서',
  'S-8': '임직원 증권',
  '424B5': '투자설명서',
  '13F-HR': '기관 보유현황',
  'SC 13D': '대량보유(5%↑)',
  'SC 13D/A': '대량보유(정정)',
  'SC 13G': '대량보유(수동)',
  'SC 13G/A': '대량보유(수동·정정)',
  '144': '매도예정 신고',
  SD: '분쟁광물 보고',
  'SC 14A': '위임장',
  CORRESP: '서신',
  UPLOAD: 'SEC 의견서',
}

export function formLabel(form) {
  return FORM_LABELS[form] || ''
}

// 양식 → 분류(배지 색상용)
export function formCategory(form) {
  if (/^10-K|^10-Q|^20-F|^40-F/.test(form)) return 'periodic'
  if (/^8-K|^6-K/.test(form)) return 'current'
  if (/^[345]$/.test(form)) return 'insider'
  if (/^SC 13|^13F/.test(form)) return 'ownership'
  if (/14A/.test(form)) return 'proxy'
  return 'other'
}

// 빠른 필터 칩
export const FORM_FILTERS = [
  { key: 'all', label: '전체', match: () => true },
  { key: 'periodic', label: '정기보고서', match: (f) => formCategory(f) === 'periodic' },
  { key: 'current', label: '수시공시', match: (f) => formCategory(f) === 'current' },
  { key: 'insider', label: '내부자', match: (f) => formCategory(f) === 'insider' },
  { key: 'ownership', label: '지분공시', match: (f) => formCategory(f) === 'ownership' },
  { key: 'proxy', label: '주주총회', match: (f) => formCategory(f) === 'proxy' },
]
