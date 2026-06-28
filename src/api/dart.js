// DART(금융감독원 전자공시) 데이터 계층 — 한국 공시.
// 무료 API 키(crtfc_key) 필요: https://opendart.fss.or.kr → 인증키 신청.
// CORS 때문에 개발 프록시('/dart') 경유. 키는 브라우저(localStorage)에만 저장.

const BASE = '/dart'
const KEY_LS = 'sd_dart_key'

export const getKey = () => {
  try {
    return localStorage.getItem(KEY_LS) || ''
  } catch {
    return ''
  }
}
export const setKey = (k) => {
  try {
    localStorage.setItem(KEY_LS, (k || '').trim())
  } catch {
    /* 무시 */
  }
}

// '005930.KS' / '035720.KQ' → '005930' (그 외엔 null = 한국 종목 아님)
export function stockCodeFromSymbol(symbol) {
  if (!symbol) return null
  const m = symbol.match(/^(\d{6})\.(KS|KQ)$/i)
  return m ? m[1] : null
}

const fmtDate8 = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
function monthsAgo8(n) {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return fmtDate8(d)
}

// DART 상태코드 → 한국어 메시지
const STATUS_MSG = {
  '000': null, // 정상
  '010': '등록되지 않은 키입니다',
  '011': '사용할 수 없는 키입니다(오류·일시정지·만료)',
  '012': '접근할 수 없는 IP입니다',
  '013': '조회된 데이터가 없습니다',
  '020': '요청 한도를 초과했습니다(일 20,000건)',
  '100': '필드의 부적절한 값입니다',
  '800': '시스템 점검 중입니다',
  '900': '정의되지 않은 오류입니다',
  '901': '사용자 계정의 개인정보 보유기간이 만료되었습니다',
}

// stock_code → { corp_code, corp_name } 매핑 (corpCode.xml ZIP 1회 로드, 세션 캐시)
let corpMapCache = null
async function loadCorpMap(key) {
  if (corpMapCache) return corpMapCache
  const res = await fetch(`${BASE}/api/corpCode.xml?crtfc_key=${encodeURIComponent(key)}`)
  if (!res.ok) throw new Error(`기업코드 로드 실패 (${res.status})`)
  const buf = await res.arrayBuffer()
  // 응답이 ZIP이 아니라 JSON 에러(키 문제)인 경우 처리
  const head = new Uint8Array(buf.slice(0, 1))[0]
  if (head !== 0x50) {
    // 'P'(PK) 아님 → 에러 JSON일 가능성
    const txt = new TextDecoder().decode(buf)
    try {
      const j = JSON.parse(txt)
      throw new Error(STATUS_MSG[j.status] || j.message || '기업코드를 가져올 수 없습니다')
    } catch (e) {
      throw new Error(e.message || '기업코드 응답이 올바르지 않습니다')
    }
  }
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(buf)
  const file = zip.file('CORPCODE.xml') || zip.file(/CORPCODE\.xml$/i)?.[0]
  if (!file) throw new Error('CORPCODE.xml을 찾을 수 없습니다')
  const xml = await file.async('string')
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const map = {}
  for (const el of doc.getElementsByTagName('list')) {
    const stock = el.getElementsByTagName('stock_code')[0]?.textContent?.trim()
    if (!stock || stock.length !== 6) continue // 상장사만
    map[stock] = {
      corp_code: el.getElementsByTagName('corp_code')[0]?.textContent?.trim(),
      corp_name: el.getElementsByTagName('corp_name')[0]?.textContent?.trim(),
    }
  }
  corpMapCache = map
  return map
}

function normalizeList(j) {
  if (j.status && STATUS_MSG[j.status] !== null && j.status !== '000') {
    const e = new Error(STATUS_MSG[j.status] || j.message || `DART 오류 (${j.status})`)
    e.code = j.status
    throw e
  }
  return (j.list || []).map((x) => ({
    id: x.rcept_no,
    corpName: x.corp_name,
    report: x.report_nm,
    filer: x.flr_nm,
    date: x.rcept_dt ? `${x.rcept_dt.slice(0, 4)}-${x.rcept_dt.slice(4, 6)}-${x.rcept_dt.slice(6, 8)}` : '',
    remark: x.rm || '',
    docUrl: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${x.rcept_no}`,
  }))
}

/**
 * 종목(한국)의 공시 목록. corp_code 매핑 후 list.json 조회.
 * @throws code:'UNSUPPORTED'(한국 종목 아님) | 'NO_KEY' | 'NOT_FOUND'
 */
export async function fetchCompanyFilings(symbol, key, months = 12) {
  if (!key) {
    const e = new Error('DART API 키가 필요합니다')
    e.code = 'NO_KEY'
    throw e
  }
  const stock = stockCodeFromSymbol(symbol)
  if (!stock) {
    const e = new Error('한국 상장 종목이 아닙니다')
    e.code = 'UNSUPPORTED'
    throw e
  }
  const map = await loadCorpMap(key)
  const hit = map[stock]
  if (!hit) {
    const e = new Error('DART 기업코드를 찾을 수 없습니다')
    e.code = 'NOT_FOUND'
    throw e
  }
  const params = new URLSearchParams({
    crtfc_key: key,
    corp_code: hit.corp_code,
    bgn_de: monthsAgo8(months),
    end_de: fmtDate8(new Date()),
    page_count: '100',
  })
  const res = await fetch(`${BASE}/api/list.json?${params}`)
  if (!res.ok) throw new Error(`공시 조회 실패 (${res.status})`)
  const j = await res.json()
  return { corpName: hit.corp_name, corpCode: hit.corp_code, filings: normalizeList(j) }
}
