import { useState, useEffect, useCallback, useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  fetchDocTree,
  fetchDoc,
  searchDocs,
  rawBase,
  githubBlobUrl,
  repoUrl,
} from '../api/github'

// 첫 진입 시 자동으로 열어줄 문서(저장소 소개).
const DEFAULT_DOC = 'README.md'

/** 경로에서 보기 좋은 파일명(확장자 제거). */
function prettyName(path) {
  const base = path.split('/').pop() || path
  return base.replace(/\.md$/i, '')
}

/**
 * ai-berkshire 저장소를 실시간으로 읽는 문서 브라우저 탭.
 * 좌측: 카테고리·폴더 트리 + 검색 / 우측: 선택 문서 마크다운 렌더링.
 */
export default function Reference() {
  const [tree, setTree] = useState(null) // { categories, total, truncated }
  const [treeErr, setTreeErr] = useState(null)
  const [loadingTree, setLoadingTree] = useState(true)

  const [openDirs, setOpenDirs] = useState(() => new Set()) // 펼친 폴더 path 집합
  const [openCats, setOpenCats] = useState(() => new Set(['(root)'])) // 펼친 카테고리
  const [query, setQuery] = useState('')

  const [path, setPath] = useState(null) // 현재 보는 문서 경로
  const [doc, setDoc] = useState('')
  const [loadingDoc, setLoadingDoc] = useState(false)
  const [docErr, setDocErr] = useState(null)

  // 트리 로드
  const loadTree = useCallback(async () => {
    setLoadingTree(true)
    setTreeErr(null)
    try {
      const t = await fetchDocTree()
      setTree(t)
    } catch (e) {
      setTreeErr(e.message || String(e))
    } finally {
      setLoadingTree(false)
    }
  }, [])

  useEffect(() => {
    loadTree()
  }, [loadTree])

  // 문서 로드
  const openDoc = useCallback(async (p) => {
    setPath(p)
    setLoadingDoc(true)
    setDocErr(null)
    try {
      const text = await fetchDoc(p)
      setDoc(text)
    } catch (e) {
      setDocErr(e.message || String(e))
      setDoc('')
    } finally {
      setLoadingDoc(false)
    }
  }, [])

  // 트리 준비되면 기본 문서 자동 오픈
  useEffect(() => {
    if (tree && !path) openDoc(DEFAULT_DOC)
  }, [tree, path, openDoc])

  const toggleDir = useCallback((p) => {
    setOpenDirs((prev) => {
      const next = new Set(prev)
      next.has(p) ? next.delete(p) : next.add(p)
      return next
    })
  }, [])

  const toggleCat = useCallback((k) => {
    setOpenCats((prev) => {
      const next = new Set(prev)
      next.has(k) ? next.delete(k) : next.add(k)
      return next
    })
  }, [])

  const results = useMemo(
    () => (tree ? searchDocs(tree.categories, query) : []),
    [tree, query]
  )

  // 상대 경로(이미지·링크)를 raw/blob 절대 URL로 변환
  const urlTransform = useCallback((url) => {
    if (/^(https?:|mailto:|#|data:)/i.test(url)) return url
    const clean = url.replace(/^\.\//, '')
    // 이미지/자산은 raw, 그 외(주로 .md 링크)는 깃허브 페이지로
    if (/\.(png|jpe?g|gif|svg|webp)$/i.test(clean)) return rawBase + clean
    return rawBase + clean
  }, [])

  return (
    <div className="ref">
      {/* 헤더 */}
      <div className="ref-head">
        <div className="ref-head-info">
          <span className="ref-repo">xbtlin/ai-berkshire</span>
          <span className="ref-sub">
            AI 시대의 가치투자 리서치 프레임워크 — 버핏·멍거·돤융핑·리루 방법론
            {tree && <> · 문서 {tree.total.toLocaleString()}개</>}
          </span>
        </div>
        <div className="ref-head-actions">
          <a className="ref-ext" href={repoUrl} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        </div>
      </div>

      <div className="ref-body">
        {/* 좌측: 네비게이션 */}
        <aside className="ref-nav">
          <input
            className="ref-search"
            type="search"
            placeholder="문서 검색 (파일명·경로)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {loadingTree ? (
            <div className="ref-nav-msg">목록 불러오는 중…</div>
          ) : treeErr ? (
            <div className="ref-nav-msg ref-err">
              {treeErr}
              <button className="ref-retry" onClick={loadTree}>
                다시 시도
              </button>
            </div>
          ) : query.trim() ? (
            // 검색 모드
            <div className="ref-results">
              <div className="ref-results-head">{results.length}건</div>
              {results.map((r) => (
                <button
                  key={r.path}
                  className={`ref-file ${path === r.path ? 'active' : ''}`}
                  onClick={() => openDoc(r.path)}
                  title={r.path}
                >
                  <span className="ref-file-name">{prettyName(r.path)}</span>
                  <span className="ref-file-cat">{r.catLabel}</span>
                </button>
              ))}
              {results.length === 0 && <div className="ref-nav-msg">결과 없음</div>}
            </div>
          ) : (
            // 트리 모드
            <div className="ref-tree">
              {tree.categories.map((cat) => (
                <div key={cat.key} className="ref-cat">
                  <button className="ref-cat-head" onClick={() => toggleCat(cat.key)}>
                    <span className="ref-caret">{openCats.has(cat.key) ? '▾' : '▸'}</span>
                    <span className="ref-cat-label">{cat.label}</span>
                    <span className="ref-cat-count">{cat.count}</span>
                  </button>
                  {openCats.has(cat.key) && (
                    <div className="ref-cat-body">
                      <TreeNodes
                        nodes={cat.root.children}
                        depth={0}
                        openDirs={openDirs}
                        toggleDir={toggleDir}
                        activePath={path}
                        onOpen={openDoc}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* 우측: 문서 */}
        <article className="ref-doc">
          {!path ? (
            <div className="ref-doc-empty">왼쪽에서 문서를 선택하세요.</div>
          ) : loadingDoc ? (
            <div className="ref-doc-empty">문서 불러오는 중…</div>
          ) : docErr ? (
            <div className="ref-doc-empty">문서 조회 실패: {docErr}</div>
          ) : (
            <>
              <div className="ref-doc-bar">
                <span className="ref-doc-path">{path}</span>
                <a
                  className="ref-ext"
                  href={githubBlobUrl(path)}
                  target="_blank"
                  rel="noreferrer"
                >
                  원문 ↗
                </a>
              </div>
              <div className="md">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  urlTransform={urlTransform}
                  components={{
                    a: ({ node, ...props }) => (
                      <a {...props} target="_blank" rel="noreferrer" />
                    ),
                  }}
                >
                  {doc}
                </ReactMarkdown>
              </div>
            </>
          )}
        </article>
      </div>

      <p className="sec-note">
        출처: GitHub <code>xbtlin/ai-berkshire</code> (MIT) · 실시간 로드 · 참고용 자료입니다(투자 권유 아님).
      </p>
    </div>
  )
}

/** 폴더/파일 노드 재귀 렌더러 */
function TreeNodes({ nodes, depth, openDirs, toggleDir, activePath, onOpen }) {
  return (
    <ul className="ref-nodes" style={{ '--depth': depth }}>
      {nodes.map((n) =>
        n.type === 'dir' ? (
          <li key={n.path} className="ref-node">
            <button className="ref-dir" onClick={() => toggleDir(n.path)}>
              <span className="ref-caret">{openDirs.has(n.path) ? '▾' : '▸'}</span>
              <span className="ref-dir-name">{n.name}</span>
            </button>
            {openDirs.has(n.path) && (
              <TreeNodes
                nodes={n.children}
                depth={depth + 1}
                openDirs={openDirs}
                toggleDir={toggleDir}
                activePath={activePath}
                onOpen={onOpen}
              />
            )}
          </li>
        ) : (
          <li key={n.path} className="ref-node">
            <button
              className={`ref-file ${activePath === n.path ? 'active' : ''}`}
              onClick={() => onOpen(n.path)}
              title={n.path}
            >
              <span className="ref-file-name">{prettyName(n.path)}</span>
            </button>
          </li>
        )
      )}
    </ul>
  )
}
