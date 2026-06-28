import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'

// SEC EDGAR는 연락처가 포함된 User-Agent를 요구한다(없으면 403).
// 배포·공유 시 아래 이메일을 본인 연락처로 바꾸는 것을 권장한다.
const SEC_UA = 'Korean Stock Terminal admin@example.com'

/**
 * Yahoo의 quoteSummary(재무·밸류에이션 데이터)는 chart/search와 달리
 * cookie + crumb 인증을 요구한다. 이 플러그인은 개발 프록시 단에서
 *   1) fc.yahoo.com 으로 세션 쿠키를 받고
 *   2) /v1/test/getcrumb 로 crumb를 받아 캐싱한 뒤
 *   3) '/yahoo/v10/finance/quoteSummary/...' 요청에 crumb를 주입해 query2로 중계한다.
 * crumb가 만료되면(Invalid Crumb) 한 번 자동 재발급 후 재시도한다.
 */
function yahooFundamentalsPlugin() {
  let auth = null // { cookie, crumb, ts }
  const TTL = 30 * 60 * 1000 // 30분

  const cookiesOf = (res) => {
    const list =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean)
    return list.map((c) => c.split(';')[0]).filter(Boolean)
  }

  async function getAuth(force) {
    if (!force && auth && Date.now() - auth.ts < TTL) return auth
    const jar = new Map()
    const collect = (res) =>
      cookiesOf(res).forEach((c) => {
        const i = c.indexOf('=')
        if (i > 0) jar.set(c.slice(0, i), c.slice(i + 1))
      })
    const toCookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')

    // 1) 세션/동의 쿠키
    try {
      collect(await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA } }))
    } catch {
      // fc.yahoo.com이 막혀도 getcrumb가 쿠키를 내려주는 경우가 있어 계속 진행
    }
    // 2) crumb (요청·응답 모두에서 쿠키 수집)
    const cr = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
      headers: { 'User-Agent': UA, cookie: toCookie() },
    })
    collect(cr)
    const crumb = (await cr.text()).trim()
    auth = { cookie: toCookie(), crumb, ts: Date.now() }
    return auth
  }

  // crumb가 필요한 Yahoo 경로(quoteSummary=재무/ETF, options=옵션 체인)를
  // query2로 중계하고 crumb를 주입한다. 클라이언트 path/query를 그대로 전달한다.
  async function fetchWithCrumb(upstreamPath, search) {
    const call = (a) => {
      const sep = search ? '&' : ''
      const url = `https://query2.finance.yahoo.com${upstreamPath}?${search}${sep}crumb=${encodeURIComponent(
        a.crumb
      )}`
      return fetch(url, { headers: { 'User-Agent': UA, cookie: a.cookie } })
    }
    let a = await getAuth(false)
    let r = await call(a)
    let text = await r.text()
    if (r.status === 401 || /Invalid (Crumb|Cookie)/i.test(text)) {
      a = await getAuth(true) // crumb 재발급 후 1회 재시도
      r = await call(a)
      text = await r.text()
    }
    return { status: r.status, text }
  }

  const CRUMB_PATHS = /^\/yahoo\/(v10\/finance\/quoteSummary|v7\/finance\/options)\//

  return {
    name: 'yahoo-fundamentals',
    configureServer(server) {
      // 내부 프록시 미들웨어보다 먼저 등록되어 crumb 필요 경로를 가로챈다.
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        if (!CRUMB_PATHS.test(url)) return next()
        try {
          const qIdx = url.indexOf('?')
          const upstreamPath = (qIdx >= 0 ? url.slice(0, qIdx) : url).replace(/^\/yahoo/, '')
          const params = new URLSearchParams(qIdx >= 0 ? url.slice(qIdx + 1) : '')
          params.delete('crumb') // 클라이언트가 보낸 crumb는 무시(서버가 주입)
          const { status, text } = await fetchWithCrumb(upstreamPath, params.toString())
          res.statusCode = status
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(text)
        } catch (e) {
          res.statusCode = 502
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: String(e && e.message ? e.message : e) }))
        }
      })
    },
  }
}

/**
 * FRED(세인트루이스 연준) 거시지표 CSV 프록시.
 * 단순 server.proxy로는 FRED HTTPS 응답 중계가 불안정해, Yahoo 플러그인처럼
 * 서버사이드 fetch로 받아 그대로 흘려보낸다(리다이렉트·TLS 안정적 처리).
 * 예: /fred/graph/fredgraph.csv?id=T10Y2Y&cosd=2026-01-01  (API 키 불필요)
 */
function fredProxyPlugin() {
  const cache = new Map() // url -> { text, status, ts }
  const TTL = 30 * 60 * 1000 // 30분 (거시지표는 하루 1회 정도 갱신)
  const isChallenge = (t) => t[0] === '<' || /<html/i.test(t.slice(0, 200))
  return {
    name: 'fred-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/fred/')) return next()
        const sendCsv = (status, text) => {
          res.statusCode = status
          res.setHeader('content-type', 'text/csv; charset=utf-8')
          res.end(text)
        }
        // 캐시 히트
        const hit = cache.get(req.url)
        if (hit && Date.now() - hit.ts < TTL) return sendCsv(hit.status, hit.text)

        const upstream = 'https://fred.stlouisfed.org' + req.url.replace(/^\/fred/, '')
        try {
          let text = ''
          let status = 502
          // 봇 챌린지(HTML)면 짧게 백오프 후 재시도
          for (let a = 0; a < 3; a++) {
            const r = await fetch(upstream, { headers: { 'User-Agent': UA, Accept: 'text/csv,text/plain,*/*' } })
            text = await r.text()
            status = r.status
            if (r.ok && !isChallenge(text)) break
            await new Promise((s) => setTimeout(s, 500 * (a + 1)))
          }
          if (status >= 200 && status < 300 && !isChallenge(text)) {
            cache.set(req.url, { text, status, ts: Date.now() })
          } else if (isChallenge(text)) {
            return sendCsv(502, 'FRED 차단됨')
          }
          sendCsv(status, text)
        } catch (e) {
          sendCsv(502, String(e && e.message ? e.message : e))
        }
      })
    },
  }
}

/**
 * FRED 공식 API 프록시 (api.stlouisfed.org).
 * 키 없는 CSV graph 엔드포인트(fred.stlouisfed.org)가 Akamai 봇 방어에 tarpit 차단당해
 * 응답을 안 주는 사례가 있어, .env의 FRED_API_KEY를 서버단에서 주입해 공식 API로 중계한다.
 * 키는 클라이언트로 나가지 않는다. 예) /fred-api/series/observations?series_id=T10Y2Y&file_type=json
 */
function fredApiProxyPlugin(apiKey) {
  const cache = new Map() // url -> { text, status, ts }
  const TTL = 30 * 60 * 1000 // 30분
  return {
    name: 'fred-api-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/fred-api/')) return next()
        const send = (status, body) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(body)
        }
        if (!apiKey) return send(500, JSON.stringify({ error: 'FRED_API_KEY가 .env에 없습니다' }))

        const hit = cache.get(req.url)
        if (hit && Date.now() - hit.ts < TTL) return send(hit.status, hit.text)

        const path = req.url.replace(/^\/fred-api/, '/fred')
        const sep = path.includes('?') ? '&' : '?'
        const upstream = `https://api.stlouisfed.org${path}${sep}api_key=${apiKey}`
        // CSV 프록시와 달리 타임아웃을 둬서 업스트림이 멈춰도 무한 대기하지 않는다.
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 12000)
        try {
          const r = await fetch(upstream, {
            headers: { 'User-Agent': UA, Accept: 'application/json' },
            signal: ctrl.signal,
          })
          const text = await r.text()
          if (r.ok) cache.set(req.url, { text, status: r.status, ts: Date.now() })
          send(r.status, text)
        } catch (e) {
          send(504, JSON.stringify({ error: String(e && e.message ? e.message : e) }))
        } finally {
          clearTimeout(timer)
        }
      })
    },
  }
}

// Yahoo Finance 엔드포인트를 프록시해 브라우저 CORS 제한을 우회한다.
// 프론트엔드에서는 항상 '/yahoo/...' 경로로 호출하면 된다.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '') // .env에서 FRED_API_KEY 로드(VITE_ 접두 불필요)
  return {
  plugins: [react(), yahooFundamentalsPlugin(), fredProxyPlugin(), fredApiProxyPlugin(env.FRED_API_KEY)],
  server: {
    // 모든 인터페이스(IPv4 127.0.0.1 + IPv6 ::1)에 바인딩.
    // 기본값은 환경에 따라 IPv6(::1)만 잡혀 브라우저의 localhost(127.0.0.1) 접속이 실패할 수 있다.
    host: true,
    proxy: {
      '/yahoo': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/yahoo/, ''),
        headers: {
          // Yahoo는 User-Agent 없는 요청을 차단하는 경우가 있다.
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      },
      // SEC EDGAR — 티커→CIK 매핑 (www.sec.gov/files)
      '/sec-files': {
        target: 'https://www.sec.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/sec-files/, '/files'),
        headers: { 'User-Agent': SEC_UA },
      },
      // SEC EDGAR — 공시 목록 (data.sec.gov)
      '/sec-data': {
        target: 'https://data.sec.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/sec-data/, ''),
        headers: { 'User-Agent': SEC_UA },
      },
      // alternative.me — 암호화폐 공포·탐욕지수. 예: /altme/fng/?limit=1
      '/altme': {
        target: 'https://api.alternative.me',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/altme/, ''),
      },
      // DART(금융감독원 전자공시) — 한국 공시. crtfc_key(무료 발급) 필요.
      // 예: /dart/api/list.json?crtfc_key=...  ·  /dart/api/corpCode.xml?crtfc_key=...(ZIP)
      '/dart': {
        target: 'https://opendart.fss.or.kr',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/dart/, ''),
        headers: { 'User-Agent': UA },
      },
      // GitHub API — '참고' 탭이 ai-berkshire 저장소 트리를 읽는다(인증 없이 60req/h).
      // 예: /github-api/repos/xbtlin/ai-berkshire/git/trees/HEAD?recursive=1
      '/github-api': {
        target: 'https://api.github.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/github-api/, ''),
        headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
      },
      // GitHub raw — 문서(.md) 원문과 이미지. CDN이라 rate limit이 사실상 없다.
      // 예: /github-raw/xbtlin/ai-berkshire/HEAD/skills/investment-research.md
      '/github-raw': {
        target: 'https://raw.githubusercontent.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/github-raw/, ''),
        headers: { 'User-Agent': UA },
      },
    },
  },
  }
})
