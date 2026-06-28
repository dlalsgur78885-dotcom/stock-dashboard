// 프로덕션 서버: 빌드된 정적 파일(dist) 서빙 + dev(vite.config.js)와 동일한 프록시.
// dev는 Vite 플러그인/server.proxy가 처리하지만, 배포 환경엔 Vite가 없으므로 같은 로직을 Express로 옮긴다.
// 실행: npm run build && node server.js   (Render/Railway: build → `npm run build`, start → `node server.js`)
// 비밀(FRED_API_KEY)은 환경변수로 주입한다. 클라이언트로 절대 내보내지 않는다.

import 'dotenv/config' // 로컬: .env 로드. 배포: 호스팅 환경변수가 우선(.env 없어도 무해)
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 8080
const FRED_API_KEY = process.env.FRED_API_KEY || ''

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
// SEC EDGAR는 연락처 포함 User-Agent를 요구한다(없으면 403). 배포 시 SEC_UA 환경변수로 본인 연락처 권장.
const SEC_UA = process.env.SEC_UA || 'Korean Stock Terminal admin@example.com'

// 업스트림 응답을 그대로 클라이언트로 중계(상태·content-type·본문 보존, 바이너리 포함)
async function relay(res, url, headers) {
  const r = await fetch(url, { headers })
  res.status(r.status)
  const ct = r.headers.get('content-type')
  if (ct) res.set('content-type', ct)
  res.send(Buffer.from(await r.arrayBuffer()))
}

// 단순 프록시(접두 제거 후 그대로 중계). dev의 server.proxy에 대응.
function proxy(target, rewrite, extraHeaders = {}) {
  return async (req, res) => {
    try {
      await relay(res, target + rewrite(req.originalUrl), { 'User-Agent': UA, ...extraHeaders })
    } catch (e) {
      res.status(502).send(String((e && e.message) || e))
    }
  }
}

// ───────────────────────── Yahoo crumb 인증 (quoteSummary·options) ─────────────────────────
// 재무/ETF·옵션 체인은 cookie+crumb를 요구한다. dev의 yahooFundamentalsPlugin과 동일 로직.
let auth = null
const AUTH_TTL = 30 * 60 * 1000
const cookiesOf = (r) => {
  const list =
    typeof r.headers.getSetCookie === 'function'
      ? r.headers.getSetCookie()
      : [r.headers.get('set-cookie')].filter(Boolean)
  return list.map((c) => c.split(';')[0]).filter(Boolean)
}
async function getAuth(force) {
  if (!force && auth && Date.now() - auth.ts < AUTH_TTL) return auth
  const jar = new Map()
  const collect = (r) =>
    cookiesOf(r).forEach((c) => {
      const i = c.indexOf('=')
      if (i > 0) jar.set(c.slice(0, i), c.slice(i + 1))
    })
  const toCookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
  try {
    collect(await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA } }))
  } catch {
    // fc.yahoo.com이 막혀도 getcrumb가 쿠키를 내려주기도 해 계속 진행
  }
  const cr = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': UA, cookie: toCookie() },
  })
  collect(cr)
  const crumb = (await cr.text()).trim()
  auth = { cookie: toCookie(), crumb, ts: Date.now() }
  return auth
}
async function fetchWithCrumb(upstreamPath, search) {
  const call = (a) => {
    const sep = search ? '&' : ''
    const url = `https://query2.finance.yahoo.com${upstreamPath}?${search}${sep}crumb=${encodeURIComponent(a.crumb)}`
    return fetch(url, { headers: { 'User-Agent': UA, cookie: a.cookie } })
  }
  let a = await getAuth(false)
  let r = await call(a)
  let text = await r.text()
  if (r.status === 401 || /Invalid (Crumb|Cookie)/i.test(text)) {
    a = await getAuth(true)
    r = await call(a)
    text = await r.text()
  }
  return { status: r.status, text }
}
const CRUMB_PATHS = /^\/yahoo\/(v10\/finance\/quoteSummary|v7\/finance\/options)\//
app.use(async (req, res, next) => {
  if (!CRUMB_PATHS.test(req.url)) return next()
  try {
    const qIdx = req.url.indexOf('?')
    const upstreamPath = (qIdx >= 0 ? req.url.slice(0, qIdx) : req.url).replace(/^\/yahoo/, '')
    const params = new URLSearchParams(qIdx >= 0 ? req.url.slice(qIdx + 1) : '')
    params.delete('crumb')
    const { status, text } = await fetchWithCrumb(upstreamPath, params.toString())
    res.status(status).type('application/json').send(text)
  } catch (e) {
    res.status(502).type('application/json').send(JSON.stringify({ error: String((e && e.message) || e) }))
  }
})

// ───────────────────────── FRED 공식 API (/fred-api, 키 주입) ─────────────────────────
// 키는 서버에서만 붙이고 클라이언트로 나가지 않는다. dev의 fredApiProxyPlugin과 동일.
const fredApiCache = new Map()
const FRED_TTL = 30 * 60 * 1000
app.use('/fred-api', async (req, res) => {
  const send = (status, body) => res.status(status).type('application/json').send(body)
  if (!FRED_API_KEY) return send(500, JSON.stringify({ error: 'FRED_API_KEY가 환경변수에 없습니다' }))
  const key = req.originalUrl
  const hit = fredApiCache.get(key)
  if (hit && Date.now() - hit.ts < FRED_TTL) return send(hit.status, hit.text)

  const apiPath = req.originalUrl.replace(/^\/fred-api/, '/fred')
  const sep = apiPath.includes('?') ? '&' : '?'
  const upstream = `https://api.stlouisfed.org${apiPath}${sep}api_key=${FRED_API_KEY}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12000)
  try {
    const r = await fetch(upstream, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal })
    const text = await r.text()
    if (r.ok) fredApiCache.set(key, { text, status: r.status, ts: Date.now() })
    send(r.status, text)
  } catch (e) {
    send(504, JSON.stringify({ error: String((e && e.message) || e) }))
  } finally {
    clearTimeout(timer)
  }
})

// ───────────────────────── FRED CSV graph (/fred, 키 불필요) ─────────────────────────
const fredCsvCache = new Map()
const isChallenge = (t) => t[0] === '<' || /<html/i.test(t.slice(0, 200))
app.use('/fred', async (req, res) => {
  const sendCsv = (status, text) => res.status(status).type('text/csv').send(text)
  const key = req.originalUrl
  const hit = fredCsvCache.get(key)
  if (hit && Date.now() - hit.ts < FRED_TTL) return sendCsv(hit.status, hit.text)

  const upstream = 'https://fred.stlouisfed.org' + req.originalUrl.replace(/^\/fred/, '')
  try {
    let text = ''
    let status = 502
    for (let a = 0; a < 3; a++) {
      const r = await fetch(upstream, { headers: { 'User-Agent': UA, Accept: 'text/csv,text/plain,*/*' } })
      text = await r.text()
      status = r.status
      if (r.ok && !isChallenge(text)) break
      await new Promise((s) => setTimeout(s, 500 * (a + 1)))
    }
    if (status >= 200 && status < 300 && !isChallenge(text)) {
      fredCsvCache.set(key, { text, status, ts: Date.now() })
    } else if (isChallenge(text)) {
      return sendCsv(502, 'FRED 차단됨')
    }
    sendCsv(status, text)
  } catch (e) {
    sendCsv(502, String((e && e.message) || e))
  }
})

// ───────────────────────── 단순 프록시들 (dev server.proxy 대응) ─────────────────────────
app.use('/yahoo', proxy('https://query1.finance.yahoo.com', (u) => u.replace(/^\/yahoo/, '')))
app.use('/sec-files', proxy('https://www.sec.gov', (u) => u.replace(/^\/sec-files/, '/files'), { 'User-Agent': SEC_UA }))
app.use('/sec-data', proxy('https://data.sec.gov', (u) => u.replace(/^\/sec-data/, ''), { 'User-Agent': SEC_UA }))
app.use('/altme', proxy('https://api.alternative.me', (u) => u.replace(/^\/altme/, '')))
app.use('/dart', proxy('https://opendart.fss.or.kr', (u) => u.replace(/^\/dart/, '')))
app.use('/github-api', proxy('https://api.github.com', (u) => u.replace(/^\/github-api/, ''), { Accept: 'application/vnd.github+json' }))
app.use('/github-raw', proxy('https://raw.githubusercontent.com', (u) => u.replace(/^\/github-raw/, '')))

// 배포 진단: 실행 중인 Node 버전·FRED 키 여부 확인 (crumb 문제 원인 추적용)
app.get('/healthz', (req, res) =>
  res.json({ ok: true, node: process.version, getSetCookie: typeof new Headers().getSetCookie === 'function', fredKey: !!FRED_API_KEY })
)

// ───────────────────────── 정적 파일 + SPA fallback ─────────────────────────
const distDir = path.join(__dirname, 'dist')
app.use(express.static(distDir))
// 위 프록시/정적에 안 걸린 경로는 SPA 진입점으로(클라이언트 라우팅 없지만 새로고침 안전)
app.get('*', (req, res) => res.sendFile(path.join(distDir, 'index.html')))

app.listen(PORT, () => {
  console.log(`stock-dashboard 서버 실행 중 · 포트 ${PORT} · FRED 키 ${FRED_API_KEY ? '있음' : '없음(거시 일부 제한)'}`)
})
