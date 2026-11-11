import { useEffect, useRef, useState } from 'react'

const PULL_THRESHOLD_PX = 60

function getScrollParent(node: HTMLElement | null): HTMLElement | null {
  if (!node) return null
  const { overflow, overflowY } = window.getComputedStyle(node)
  if (/scroll|auto/.test(overflow + overflowY)) return node
  return getScrollParent(node.parentElement as HTMLElement | null)
}

export function usePullToRefresh(onRefresh: () => void | Promise<unknown>) {
  const containerRef = useRef<HTMLElement | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  // null = no gesture in progress (avoids clientY=0 sentinel collision)
  const startYRef = useRef<number | null>(null)
  const isRefreshingRef = useRef(false)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  useEffect(() => {
    const anchor = containerRef.current
    if (!anchor) return
    // Climb to the actual scrollable ancestor (e.g. <main> in SFLayout)
    const el = getScrollParent(anchor) ?? anchor

    const onTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current) return
      startYRef.current = el.scrollTop === 0 ? e.touches[0].clientY : null
    }

    const onTouchEnd = async (e: TouchEvent) => {
      if (startYRef.current === null || isRefreshingRef.current) return
      const diff = e.changedTouches[0].clientY - startYRef.current
      startYRef.current = null
      if (el.scrollTop === 0 && diff > PULL_THRESHOLD_PX) {
        isRefreshingRef.current = true
        setIsRefreshing(true)
        try {
          await onRefreshRef.current()
        } finally {
          isRefreshingRef.current = false
          setIsRefreshing(false)
        }
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchend', onTouchEnd)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { containerRef, isRefreshing }
}
