import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { AdminConsultation } from '@/features/admin/types'
import { SELECT_PRISE_EN_CHARGE, priseEnCharge } from '@/features/coordination/types'

interface UseAdminConsultationsParams {
  dateDebut: string | null
  dateFin: string | null
}

interface RapportRow {
  id: string
  service: string | null
  diagnostic: string | null
  ville: string | null
  source_decouverte: string | null
  duree_totale_prise_en_charge_s: number | null
  heure_completion: string | null
  resultat: string | null
  motifs: string[] | null
  age: number | null
  sexe: string | null
  profession: string | null
  duree_appel: number | null
  commentaires: string | null
  centres_orientes: unknown
  notifie_post_consultation_at: string | null
  satisfaction_reponse: string | null
  echec_notification_post_consultation_at: string | null
  echec_notification_post_consultation_detail: string | null
  avis_traite_at: string | null
}

// Même logique que useStatistiques.ts (coordination) : on part de `demandes` (tout le cycle
// de vie, pas seulement les consultations avec rapport) et on joint le rapport quand il existe.
export function useAdminConsultations({ dateDebut, dateFin }: UseAdminConsultationsParams) {
  return useQuery({
    queryKey: ['admin', 'consultations', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminConsultation[]> => {
      // Pas de plafond : l'admin doit pouvoir tout extraire pour ses analyses. On
      // pagine par tranches de 1000 jusqu'à épuisement (contourne aussi un éventuel
      // max-rows côté serveur) — l'ancien .limit(1000) coupait silencieusement les
      // plus anciennes. Tri sur heure_arrivee_patiente : pour les lignes historiques
      // importées c'est l'Horodateur du Google Form (vraie date de consultation),
      // pas la date d'import — c'est donc le bon champ pour l'ordre chronologique.
      // NULLS LAST pour qu'une éventuelle ligne sans date tombe en fin, pas en tête.
      const PAGE = 1000
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- select imbriqué, champs recastés dans le map (comme la version d'origine)
      const rows: any[] = []
      for (let from = 0; ; from += PAGE) {
        let query = supabase
          .from('demandes')
          .select(`
            id,
            identifiant_unique,
            statut,
            canal,
            tel,
            message_patiente,
            heure_arrivee_patiente,
            heure_saisie_systeme,
            est_historique,
            notes,
            motif_annulation,
            motif_annulation_autre,
            justificatif_depassement,
            justificatif_depassement_autre,
            service_type,
            urgence,
            paiement_patiente_id,
            created_by,
            sf_assignee:users!sf_assignee_id(nom, prenom),
            ${SELECT_PRISE_EN_CHARGE},
            teleconseils!demande_id(
              rapports_conseil!teleconseil_id(
                id,
                service,
                diagnostic,
                ville,
                source_decouverte,
                duree_totale_prise_en_charge_s,
                heure_completion,
                resultat,
                motifs,
                age,
                sexe,
                profession,
                duree_appel,
                commentaires,
                centres_orientes,
                notifie_post_consultation_at,
                satisfaction_reponse,
                echec_notification_post_consultation_at,
                echec_notification_post_consultation_detail,
                avis_traite_at
              )
            )
          `)
          .order('heure_arrivee_patiente', { ascending: false, nullsFirst: false })
          .range(from, from + PAGE - 1)

        if (dateDebut) query = query.gte('heure_arrivee_patiente', dateDebut)
        if (dateFin) query = query.lte('heure_arrivee_patiente', dateFin)

        const { data, error } = await query

        if (error) {
          toast.error(mapErrorToFrench(error))
          throw error
        }

        const page = data ?? []
        rows.push(...page)
        if (page.length < PAGE) break
      }

      return rows.map(row => {
        const sf = row.sf_assignee as { nom: string; prenom: string } | null
        const rapport =
          (row.teleconseils as { rapports_conseil: RapportRow | null }[])
            ?.find(t => t.rapports_conseil !== null)
            ?.rapports_conseil ?? null

        const centresOrientes = (() => {
          const raw = rapport?.centres_orientes
          if (!raw) return null
          if (typeof raw === 'string') { try { return JSON.parse(raw) } catch { return null } }
          return raw as AdminConsultation['centresOrientes']
        })()

        return {
          id: row.id,
          rapportId: rapport?.id ?? null,
          identifiantUnique: row.identifiant_unique,
          statut: row.statut,
          sfNom: sf?.nom ?? '—',
          sfPrenom: sf?.prenom ?? '',
          priseEnCharge: (() => { const p = priseEnCharge(row); return p ? `${p.label} ${p.nom}` : '' })(),
          canal: row.canal,
          tel: row.tel,
          messagePatiente: row.message_patiente,
          heureArriveePatiente: row.heure_arrivee_patiente,
          heureSaisieSysteme: row.heure_saisie_systeme,
          heureCompletion: rapport?.heure_completion ?? null,
          dureeTotalePriseEnChargeS: rapport?.duree_totale_prise_en_charge_s ?? null,
          service: rapport?.service ?? '',
          diagnostic: rapport?.diagnostic ?? null,
          motifs: rapport?.motifs ?? [],
          dureeAppel: rapport?.duree_appel ?? null,
          resultat: rapport?.resultat ?? '',
          age: rapport?.age ?? null,
          sexe: rapport?.sexe ?? null,
          profession: rapport?.profession ?? null,
          villePatiente: rapport?.ville ?? null,
          centresOrientes,
          sourceDecouverte: rapport?.source_decouverte ?? null,
          commentaires: rapport?.commentaires ?? null,
          estHistorique: row.est_historique,
          notes: row.notes,
          motifAnnulation: row.motif_annulation,
          motifAnnulationAutre: row.motif_annulation_autre,
          justificatifDepassement: row.justificatif_depassement,
          justificatifDepassementAutre: row.justificatif_depassement_autre,
          servicePatiente: row.service_type,
          urgence: row.urgence,
          paiementPatienteId: row.paiement_patiente_id,
          notifiePostConsultationAt: rapport?.notifie_post_consultation_at ?? null,
          satisfactionReponse: rapport?.satisfaction_reponse ?? null,
          echecNotificationPostConsultationAt: rapport?.echec_notification_post_consultation_at ?? null,
          echecNotificationPostConsultationDetail: rapport?.echec_notification_post_consultation_detail ?? null,
          avisTraiteAt: rapport?.avis_traite_at ?? null,
        }
      })
    },
  })
}
