import { useLayoutEffect, type MouseEvent } from 'react'
import { useLocation, useNavigationType } from 'react-router'

const scrollPositions = new Map<string, number>()

export function rememberBreakdownOrigin(event: MouseEvent, key: string) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  scrollPositions.set(key, window.scrollY)
  if (scrollPositions.size > 30) {
    const oldest = scrollPositions.keys().next().value
    if (oldest !== undefined) scrollPositions.delete(oldest)
  }
}

export function useBreakdownScrollRestore(ready: boolean) {
  const { key } = useLocation()
  const navigation = useNavigationType()
  useLayoutEffect(() => {
    if (!ready || navigation !== 'POP') return
    const position = scrollPositions.get(key)
    if (position === undefined) return
    scrollPositions.delete(key)
    if (window.scrollY !== position) window.scrollTo(0, position)
  }, [key, navigation, ready])
}

export function useBreakdownScrollStart() {
  const { key } = useLocation()
  const navigation = useNavigationType()
  useLayoutEffect(() => {
    if (navigation === 'PUSH' && window.scrollY !== 0) window.scrollTo(0, 0)
  }, [key, navigation])
}
