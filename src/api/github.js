// '참고' 탭 데이터 계층.
// ai-berkshire(가치투자 리서치 프레임워크) GitHub 저장소를 실시간으로 읽어
// 문서(.md)를 트리로 탐색·렌더링한다. 개발 프록시 '/github-api', '/github-raw' 경유(CORS 우회).

const REPO = 'xbtlin/ai-berkshire'
const REF = 'HEAD' // 기본 브랜치의 최신 커밋
const API = '/github-api'
const RAW = '/github-raw'

// 트리/문서를 같은 세션 동안 재요청하지 않도록 메모리 캐시(GitHub API rate limit 보호).
let _treeCache = null
const _docCache = new Map()

// 최상위 디렉터리 → 한국어 라벨·설명·정렬 순서. 여기 없는 디렉터리는 자동으로 뒤에 붙는다.
const CATEGORY_META = {
  '': { label: '핵심 문서', desc: '소개·전체 가이드(README 등)', order: 0 },
  skills: { label: '스킬 · Claude Code', desc: '18개 리서치 스킬', order: 1 },
  'codex-skills': { label: '스킬 · Codex', desc: 'Codex용 스킬(SKILL.md)', order: 2 },
  'codex-prompts': { label: '프롬프트 · Codex', desc: 'Codex 프롬프트', order: 3 },
  docs: { label: '문서', desc: '로드맵·기고', order: 4 },
  reports: { label: '투자 리서치 보고서', desc: '회사·산업별 심층 리포트', order: 5 },
  筛选公司: { label: '기업 스크리닝', desc: '종목 풀·선별 결과', order: 6 },
  实盘记录: { label: '실전 매매 기록', desc: '실계좌 매매·미러 테스트', order: 7 },
}

/** 저장소 raw 베이스 URL(상대 이미지/링크 절대화에 사용). */
export const rawBase = `${RAW}/${REPO}/${REF}/`

/** 특정 문서의 GitHub 웹 페이지 URL(원문 보기 링크). */
export function githubBlobUrl(path) {
  return `https://github.com/${REPO}/blob/${REF}/${encodeURI(path)}`
}

/** 저장소 메인 페이지 URL. */
export const repoUrl = `https://github.com/${REPO}`

/**
 * 저장소 전체 트리를 가져와 .md 파일만 추려, 최상위 카테고리별로 묶은 중첩 트리를 만든다.
 * @returns {Promise<{categories: Array, total: number, truncated: boolean}>}
 */
export async function fetchDocTree() {
  if (_treeCache) return _treeCache

  const res = await fetch(`${API}/repos/${REPO}/git/trees/${REF}?recursive=1`)
  if (!res.ok) {
    if (res.status === 403) throw new Error('GitHub 요청 한도 초과(잠시 후 다시 시도)')
    throw new Error(`저장소 트리 조회 실패 (${res.status})`)
  }
  const data = await res.json()
  const blobs = (data.tree || []).filter(
    (t) => t.type === 'blob' && t.path.toLowerCase().endsWith('.md')
  )

  // 최상위 디렉터리별로 그룹핑
  const byTop = new Map()
  for (const b of blobs) {
    const slash = b.path.indexOf('/')
    const top = slash === -1 ? '' : b.path.slice(0, slash)
    if (!byTop.has(top)) byTop.set(top, [])
    byTop.get(top).push(b.path)
  }

  const categories = [...byTop.entries()]
    .map(([top, paths]) => {
      const meta = CATEGORY_META[top] || { label: top, desc: '', order: 99 }
      return {
        key: top || '(root)',
        label: meta.label,
        desc: meta.desc,
        order: meta.order,
        count: paths.length,
        // 카테고리 내부를 폴더 계층 트리로 구성(루트는 한 단계 벗겨서)
        root: buildNested(paths, top),
      }
    })
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))

  _treeCache = { categories, total: blobs.length, truncated: !!data.truncated }
  return _treeCache
}

/**
 * 평면 경로 목록을 중첩 폴더 트리로 변환.
 * 노드: 폴더 = {type:'dir', name, path, children[]}, 파일 = {type:'file', name, path}
 * @param {string} stripTop  벗겨낼 최상위 디렉터리(카테고리). '' 이면 그대로.
 */
function buildNested(paths, stripTop) {
  const root = { type: 'dir', name: '', path: '', children: [] }
  for (const full of paths) {
    const rel = stripTop ? full.slice(stripTop.length + 1) : full // 카테고리 접두 제거
    const parts = rel.split('/')
    let node = root
    let acc = stripTop ? stripTop : ''
    parts.forEach((part, i) => {
      acc = acc ? `${acc}/${part}` : part
      if (i === parts.length - 1) {
        node.children.push({ type: 'file', name: part, path: full })
      } else {
        let dir = node.children.find((c) => c.type === 'dir' && c.name === part)
        if (!dir) {
          dir = { type: 'dir', name: part, path: acc, children: [] }
          node.children.push(dir)
        }
        node = dir
      }
    })
  }
  sortTree(root)
  return root
}

// 폴더 먼저, 그다음 파일. 각각 이름순(로캘 정렬).
function sortTree(node) {
  if (!node.children) return
  node.children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name, 'ko')
  })
  node.children.forEach(sortTree)
}

/** 문서(.md) 원문 텍스트를 가져온다. */
export async function fetchDoc(path) {
  if (_docCache.has(path)) return _docCache.get(path)
  const res = await fetch(`${RAW}/${REPO}/${REF}/${encodeURI(path)}`)
  if (!res.ok) throw new Error(`문서 조회 실패 (${res.status})`)
  const text = await res.text()
  _docCache.set(path, text)
  return text
}

/** 트리 전체에서 파일명/경로로 검색(소문자 부분일치). */
export function searchDocs(categories, query) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out = []
  const walk = (node, catLabel) => {
    for (const c of node.children) {
      if (c.type === 'file') {
        if (c.path.toLowerCase().includes(q)) out.push({ ...c, catLabel })
      } else {
        walk(c, catLabel)
      }
    }
  }
  for (const cat of categories) walk(cat.root, cat.label)
  return out.slice(0, 60) // 너무 많으면 잘라서 가볍게
}
