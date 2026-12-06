import { useCallback, useRef, useState } from 'react'

export function useHistory<T>(initial: T[]) {
  const [items, setItems] = useState(initial)
  const past = useRef<T[][]>([])
  const future = useRef<T[][]>([])

  const push = useCallback((next: T[] | ((prev: T[]) => T[])) => {
    setItems((prev) => {
      past.current.push(prev)
      future.current = []
      return typeof next === 'function' ? next(prev) : next
    })
  }, [])

  const undo = useCallback(() => {
    setItems((prev) => {
      const p = past.current.pop()
      if (!p) return prev
      future.current.push(prev)
      return p
    })
  }, [])

  const redo = useCallback(() => {
    setItems((prev) => {
      const f = future.current.pop()
      if (!f) return prev
      past.current.push(prev)
      return f
    })
  }, [])

  const reset = useCallback((els: T[]) => {
    setItems(els)
    past.current = []
    future.current = []
  }, [])

  return { items, push, undo, redo, reset }
}
