import { useEffect, useState } from 'react'
import { getOfflineQueue, OFFLINE_QUEUE_CHANGED } from '@/lib/idb'

export function useOfflineQueue() {
  const [hasPending, setHasPending] = useState(false)

  useEffect(() => {
    const check = async () => {
      const queue = await getOfflineQueue()
      setHasPending(queue.length > 0)
    }
    check()
    window.addEventListener(OFFLINE_QUEUE_CHANGED, check)
    return () => window.removeEventListener(OFFLINE_QUEUE_CHANGED, check)
  }, [])

  return { hasPending }
}
