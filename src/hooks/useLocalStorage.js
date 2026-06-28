import { useState, useEffect } from 'react'

/** localStorage에 동기화되는 상태 훅. 새로고침해도 관심종목/포트폴리오가 유지된다. */
export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = window.localStorage.getItem(key)
      return stored != null ? JSON.parse(stored) : initialValue
    } catch {
      return initialValue
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // 저장 실패는 무시 (용량 초과 등)
    }
  }, [key, value])

  return [value, setValue]
}
