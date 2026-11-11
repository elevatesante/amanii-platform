import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import { useReattributionAuto } from './useReattributionAuto'

interface UseGestionTimeoutsParams {
  tick: number
}

export function useGestionTimeouts({ tick }: UseGestionTimeoutsParams): void {
  const processingIds = useRef<Set<string>>(new Set())
  const channelNameRef = useRef(`teleconseils:cc-timeouts-${Math.random().toString(36).slice(2)}`)
  const { mutate: reattribuer } = useReattributionAuto()

  function handlePotentialTimeout(teleconseilId: string, demandeId: string) {
    if (processingIds.current.has(teleconseilId)) return
    processingIds.current.add(teleconseilId)
    reattribuer(
      { demandeId },
      { onSettled: () => processingIds.current.delete(teleconseilId) },
    )
  }

  // Vérification des timeouts à chaque tick (30s)
  useEffect(() => {
    async function checkExpires() {
      const { data: expires, error: expireError } = await supabase
        .from('teleconseils')
        .select('id, demande_id')
        .eq('statut', 'en_attente_sf')
        .lt('heure_expiration', new Date().toISOString())

      if (expireError) {
        toast.error(mapErrorToFrench(expireError))
        return
      }

      for (const t of expires ?? []) {
        handlePotentialTimeout(t.id, t.demande_id)
      }

      // Filet de sécurité pour les refus explicites : si la SF a refusé pendant que
      // personne n'était sur cette page (le realtime ci-dessous ne peut pas rattraper
      // un événement déjà passé), on retrouve ici les refus jamais renvoyés en file d'attente.
      const { data: refuses, error: refusError } = await supabase
        .from('teleconseils')
        .select('id, sf_id, demande_id, demande:demandes(statut, sf_assignee_id)')
        .eq('statut', 'timeout_sf')
        .eq('action_sf', 'refuse')

      if (refusError) {
        toast.error(mapErrorToFrench(refusError))
        return
      }

      for (const t of refuses ?? []) {
        const demande = t.demande as unknown as { statut: string; sf_assignee_id: string | null } | null
        // Uniquement si la demande est toujours « en attente » de CE refus précis
        // (pas déjà remise en file d'attente entre-temps)
        if (demande?.statut === 'en_attente_sf' && demande.sf_assignee_id === t.sf_id) {
          handlePotentialTimeout(t.id, t.demande_id)
        }
      }
    }

    checkExpires()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  // Abonnement Realtime — réagit uniquement aux refus SF explicites (action_sf='refuse')
  // Les timeouts par expiration sont gérés par le tick ci-dessus
  useEffect(() => {
    const channel = supabase
      .channel(channelNameRef.current)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'teleconseils' },
        async (payload) => {
          const newRow = payload.new as {
            statut?: string
            action_sf?: string | null
            id?: string
            demande_id?: string
          }

          // Uniquement les refus SF explicites (pas les timeouts déjà traités par le tick)
          if (
            newRow.statut !== 'timeout_sf' ||
            newRow.action_sf !== 'refuse' ||
            !newRow.id ||
            !newRow.demande_id
          )
            return

          // Vérifier que la demande est encore en_attente_sf avant de la remettre en file
          const { data: demande } = await supabase
            .from('demandes')
            .select('statut')
            .eq('id', newRow.demande_id)
            .single()

          if (demande?.statut === 'en_attente_sf') {
            handlePotentialTimeout(newRow.id, newRow.demande_id)
          }
        },
      )
      .subscribe()

    // Cleanup obligatoire (ARCH-6)
    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
