import { useLayoutEffect } from 'react'

const blockers = new Set<symbol>()

export function hasBlockedWork() {
  return blockers.size > 0
}

export function startUpdateBlocker() {
  const key = Symbol()
  blockers.add(key)
  return () => {
    blockers.delete(key)
  }
}

export function useUpdateBlocker(blocked: boolean) {
  useLayoutEffect(() => {
    if (blocked) return startUpdateBlocker()
  }, [blocked])
}
