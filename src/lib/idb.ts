import { get, set, del, update } from 'idb-keyval'
import type { Centre, OfflineReport } from '@/types/app'

export const OFFLINE_QUEUE_KEY = 'offline_queue'
export const CENTRES_CACHE_KEY = 'centres_cache'

export async function getOfflineQueue(): Promise<OfflineReport[]> {
  return (await get<OfflineReport[]>(OFFLINE_QUEUE_KEY)) ?? []
}

export async function addToOfflineQueue(report: OfflineReport): Promise<void> {
  await update<OfflineReport[]>(OFFLINE_QUEUE_KEY, (queue = []) => [...queue, report])
}

export async function removeFromOfflineQueue(id: string): Promise<void> {
  await update<OfflineReport[]>(OFFLINE_QUEUE_KEY, (queue = []) => queue.filter((r) => r.id !== id))
}

export async function updateOfflineQueueItem(id: string, updates: Partial<OfflineReport>): Promise<void> {
  await update<OfflineReport[]>(OFFLINE_QUEUE_KEY, (queue = []) =>
    queue.map(r => r.id === id ? { ...r, ...updates } : r)
  )
}

export async function getCentresCache(): Promise<Centre[]> {
  return (await get<Centre[]>(CENTRES_CACHE_KEY)) ?? []
}

export async function setCentresCache(centres: Centre[]): Promise<void> {
  await set(CENTRES_CACHE_KEY, centres)
}

export const DRAFT_RAPPORT_PREFIX = 'draft_rapport_'
export const OFFLINE_QUEUE_CHANGED = 'offlineQueueChanged'

export function dispatchQueueChanged(): void {
  window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED))
}

export async function getDraftRapport(teleconseilId: string): Promise<Partial<Record<string, unknown>> | null> {
  return (await get<Partial<Record<string, unknown>>>(`${DRAFT_RAPPORT_PREFIX}${teleconseilId}`)) ?? null
}

export async function setDraftRapport(teleconseilId: string, data: Partial<Record<string, unknown>>): Promise<void> {
  await set(`${DRAFT_RAPPORT_PREFIX}${teleconseilId}`, data)
}

export async function removeDraftRapport(teleconseilId: string): Promise<void> {
  await del(`${DRAFT_RAPPORT_PREFIX}${teleconseilId}`)
}
