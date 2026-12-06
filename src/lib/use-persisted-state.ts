import { useState, useEffect } from 'react'

/**
 * Like useState, but persists value to localStorage.
 * Lazy-initializes from storage on first render.
 */
export function usePersistedState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw != null) return JSON.parse(raw) as T
    } catch { /* ignore corrupt data */ }
    return defaultValue
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch { /* storage full — ignore */ }
  }, [key, value])

  return [value, setValue]
}
