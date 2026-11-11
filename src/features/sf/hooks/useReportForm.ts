import { useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { detectCountryFromPhone } from '@/lib/phoneCountry'
import { useTeleconseilTel } from '@/features/sf/hooks/useTeleconseils'
import {
  getDraftRapport,
  setDraftRapport,
  removeDraftRapport,
  getOfflineQueue,
  addToOfflineQueue,
  removeFromOfflineQueue,
  updateOfflineQueueItem,
  dispatchQueueChanged,
} from '@/lib/idb'
import type { OfflineReport } from '@/types/app'

export interface ReportFormData {
  // Étape 1 — La patiente (obligatoires : age, sexe, ville)
  age: string
  sexe: '' | 'Féminin' | 'Masculin'
  profession: string
  pays: string     // pré-rempli depuis l'indicatif du tel de la demande, reste modifiable
  ville: string
  commune: string  // optionnel — stocké dans rapports_conseil.quartier

  // Étape 2 — Le téléconseil (obligatoires : service[], motifs[], diagnostic, duree, resultat)
  service: string[]   // motifs de l'échange (multi-select)
  motifs: string[]    // symptômes (dynamiques selon service)
  diagnostic: string
  type_echange: string
  duree: string
  resultat: Array<'resolu' | 'orientation_centre' | 'necessite_suivi' | 'non_resolu' | 'en_cours'>
  commentaires: string
  source_decouverte: string[]
  date_suivi_suggeree: string

  // Centres (étape 3 si orientation_centre)
  centres_orientes: Array<{ nom: string; ville: string; localite?: string; telephone?: string; pays?: string; adresse?: string; carte?: string }>

  // Dérivé au moment de la soumission
  suivi_recommande: boolean
}

export const INITIAL_FORM_DATA: ReportFormData = {
  age: '', sexe: '', profession: '',
  pays: '', ville: '', commune: '',
  service: [], motifs: [], diagnostic: '', type_echange: '',
  duree: '', resultat: [], commentaires: '',
  source_decouverte: [], date_suivi_suggeree: '',
  centres_orientes: [],
  suivi_recommande: false,
}

async function submitViaRPC(data: ReportFormData, teleconseilId: string): Promise<void> {
  if (teleconseilId.startsWith('mock-')) throw new Error('Données de démonstration — rapport non envoyé')

  const needsSuivi = data.resultat.includes('necessite_suivi')

  const { error } = await supabase.rpc('submit_rapport', {
    p_teleconseil_id:      teleconseilId,
    p_age:                 parseInt(data.age, 10),
    p_sexe:                data.sexe,
    p_profession:          data.profession || null,
    p_statut_marital:      null,
    p_pays:                data.pays || null,
    p_ville:               data.ville,
    p_quartier:            data.commune || null,
    p_service:             data.service.join(' | '),
    p_motifs:              data.motifs,
    p_diagnostic:          data.diagnostic.trim(),
    p_type_echange:        null,
    p_duree_appel:         parseInt(data.duree, 10),
    p_resultat:            data.resultat.join(' | '),
    p_commentaires:        data.commentaires || null,
    p_source_decouverte:   data.source_decouverte.length > 0 ? data.source_decouverte.join(' | ') : null,
    p_centres_orientes:    data.centres_orientes.length > 0 ? data.centres_orientes : null,
    p_suivi_recommande:    needsSuivi,
    p_date_suivi_suggeree: needsSuivi ? (data.date_suivi_suggeree || null) : null,
  })
  if (error) throw new Error(error.message || 'Téléconseil introuvable ou non autorisé')

  // Fire-and-forget : déclenche les messages WhatsApp post-consultation (bot d'accueil).
  // Ne doit jamais bloquer ni faire échouer la soumission du rapport pour la SF.
  fetch('/api/whatsapp/notify-post-consultation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teleconseil_id: teleconseilId }),
  }).catch((err) => console.error('[useReportForm] notify-post-consultation a échoué', err))
}

const MAX_SYNC_ATTEMPTS = 3
let isSyncing = false  // singleton module-level : empêche les syncs concurrentes même si plusieurs instances montent

export function useReportForm(teleconseilId: string) {
  const queryClient = useQueryClient()
  const [formData, setFormData] = useState<ReportFormData>(INITIAL_FORM_DATA)
  const [currentStep, setCurrentStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const TOTAL_STEPS = 3

  // Pré-remplissage du Pays depuis l'indicatif du tel de la demande liée — jamais
  // écrasé si déjà rempli (brouillon restauré ou modification manuelle par la SF).
  const { data: patienteTel } = useTeleconseilTel(teleconseilId, 'accepte')
  useEffect(() => {
    if (!patienteTel) return
    const detected = detectCountryFromPhone(patienteTel)
    if (!detected) return
    setFormData(prev => (prev.pays ? prev : { ...prev, pays: detected }))
  }, [patienteTel])

  // Restauration du brouillon au mount
  useEffect(() => {
    getDraftRapport(teleconseilId).then(draft => {
      if (!draft) return
      const d = draft as Record<string, unknown>
      // Migration: service était une string dans les anciens drafts, maintenant c'est un tableau
      if (typeof d.service === 'string') {
        d.service = d.service ? [d.service] : []
      }
      // Migration: source_decouverte était une string dans les anciens drafts, maintenant un tableau
      if (typeof d.source_decouverte === 'string') {
        d.source_decouverte = d.source_decouverte ? [d.source_decouverte] : []
      }
      setFormData(prev => ({ ...prev, ...(d as Partial<ReportFormData>) }))
    })
  }, [teleconseilId])

  // Autosave debounce 2s — currentStep inclus pour AC-10 (sauvegarde au changement d'étape)
  useEffect(() => {
    const t = setTimeout(() => {
      setDraftRapport(teleconseilId, formData as unknown as Partial<Record<string, unknown>>)
    }, 2000)
    return () => clearTimeout(t)
  }, [formData, teleconseilId, currentStep])

  // Sync offline queue à la reconnexion
  useEffect(() => {
    const sync = async () => {
      if (isSyncing) return  // garde in-flight : empêche les syncs concurrentes
      isSyncing = true
      try {
        const queue = await getOfflineQueue()
        let synced = 0
        for (const report of queue) {
          if (report.attempts >= MAX_SYNC_ATTEMPTS) {
            await removeFromOfflineQueue(report.id)
            dispatchQueueChanged()
            toast.error("Un rapport n'a pas pu être envoyé après plusieurs tentatives.")
            continue
          }
          try {
            await submitViaRPC(report.payload as unknown as ReportFormData, report.teleconseil_id)
            await removeFromOfflineQueue(report.id)
            await removeDraftRapport(report.teleconseil_id)
            dispatchQueueChanged()
            synced++
          } catch {
            try {
              await updateOfflineQueueItem(report.id, { attempts: report.attempts + 1 })
            } catch { /* IDB échoue ; réessayé au prochain cycle de sync */ }
          }
        }
        dispatchQueueChanged()  // assure que le badge reflète l'état final même en cas d'échec partiel
        if (synced > 0) {
          queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
          toast.success('Rapport synchronisé avec succès.')
        }
      } finally {
        isSyncing = false
      }
    }
    // Au montage aussi, pas seulement sur l'événement 'online' : navigator.onLine peut
    // rester à true en continu malgré une coupure réelle (pas de transition détectée),
    // donc rouvrir l'appli est le seul moment où on retente sans dépendre de cet événement.
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [queryClient])

  function setField<K extends keyof ReportFormData>(key: K, value: ReportFormData[K]) {
    setFormData(prev => ({ ...prev, [key]: value }))
  }

  function nextStep() {
    setCurrentStep(prev => Math.min(prev + 1, TOTAL_STEPS))
  }

  function prevStep() {
    setCurrentStep(prev => Math.max(prev - 1, 1))
  }

  // Erreurs métier définitives renvoyées par submit_rapport() — resoumettre ne changera
  // rien (le téléconseil n'est simplement plus dans le bon état), donc on ne les fait PAS
  // repasser par la file hors-ligne : la SF doit voir l'erreur telle quelle.
  function isErreurDefinitive(err: unknown): boolean {
    const message = err instanceof Error ? err.message : ''
    return message.includes('Téléconseil introuvable ou non autorisé')
      || message.includes('Demande introuvable pour ce téléconseil')
  }

  async function enqueueOffline(dataToSubmit: ReportFormData): Promise<void> {
    const report: OfflineReport = {
      id: crypto.randomUUID(),
      teleconseil_id: teleconseilId,
      payload: dataToSubmit as unknown as Record<string, unknown>,
      created_at: new Date().toISOString(),
      attempts: 0,
    }
    try {
      await addToOfflineQueue(report)
    } catch {
      toast.error('Impossible de sauvegarder le rapport hors ligne.')
      throw new Error('IDB write failed')
    }
    dispatchQueueChanged()
    await removeDraftRapport(teleconseilId)
  }

  // `overrides` permet de soumettre avec des valeurs plus fraîches que `formData` sans
  // attendre un re-render (ex. durée saisie dans la modal finale juste avant l'envoi —
  // un setField() suivi d'un submitReport() immédiat lirait encore l'ancien formData
  // à cause du batching React).
  async function submitReport(overrides: Partial<ReportFormData> = {}): Promise<'online' | 'offline'> {
    setIsSubmitting(true)
    const dataToSubmit = { ...formData, ...overrides }
    try {
      if (navigator.onLine) {
        // navigator.onLine peut mentir (connecté à un réseau sans accès internet réel,
        // signal mobile trop faible pour aboutir) — trouvé le 2026-08-18 : un rapport
        // resté bloqué en base sans qu'aucune requête n'atteigne jamais le serveur. Toute
        // erreur qui n'est pas une erreur métier définitive est donc traitée comme une
        // panne réseau passagère : mise en file pour renvoi automatique à la reconnexion,
        // plutôt que perdue avec juste un message d'erreur que la SF doit gérer seule.
        try {
          await submitViaRPC(dataToSubmit, teleconseilId)
          await removeDraftRapport(teleconseilId)
          queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
          toast.success('Rapport soumis avec succès 🎉')
          return 'online'
        } catch (err) {
          if (isErreurDefinitive(err)) throw err
          await enqueueOffline(dataToSubmit)
          toast.info("Connexion instable — rapport sauvegardé, il sera envoyé automatiquement dès que possible.")
          return 'offline'
        }
      } else {
        await enqueueOffline(dataToSubmit)
        toast.info('Rapport sauvegardé. Il sera envoyé dès votre reconnexion.')
        return 'offline'
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return { formData, setFormData, setField, currentStep, setCurrentStep, nextStep, prevStep, TOTAL_STEPS, isSubmitting, submitReport }
}
