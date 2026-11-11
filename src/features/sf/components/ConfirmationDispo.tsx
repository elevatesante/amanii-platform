import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { Button, toast } from '@/components/ui'

// Confirmation des disponibilités depuis la notification (Sophietall, 2026-10-19) : chaque
// matin « Aujourd'hui tu es dispo le matin et le soir. Tu confirmes ? » et le dimanche soir
// pour la semaine (api/cron/check-delais.ts, api/_lib/rappelDispoDimanche.ts). Les boutons de
// la notification ouvrent cette carte : ?confirmer=jour|semaine, &reponse=oui si elle a
// déjà dit oui. « Ce matin seulement » / « Pas dispo aujourd'hui » retirent les créneaux du
// jour, jamais un créneau où une patiente lui est déjà attribuée (verrouille).

type Creneau = 'matin' | 'apres_midi' | 'soir'
const LIBELLE: Record<Creneau, string> = { matin: 'le matin', apres_midi: "l'après-midi", soir: 'le soir' }
const ORDRE: Creneau[] = ['matin', 'apres_midi', 'soir']

export function resumerJournee(creneaux: Creneau[]): string {
  const l = ORDRE.filter((c) => creneaux.includes(c)).map((c) => LIBELLE[c])
  return l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`
}

interface Props {
  sfId: string
  confirmer: 'jour' | 'semaine'
  dejaOui: boolean
  onFermer: () => void
}

export function ConfirmationDispo({ sfId, confirmer, dejaOui, onFermer }: Props) {
  const queryClient = useQueryClient()
  const aujourdHui = format(new Date(), 'yyyy-MM-dd')
  const [reponse, setReponse] = useState<string | null>(dejaOui ? 'oui' : null)
  const [enCours, setEnCours] = useState(false)

  const { data: jour = [], isLoading } = useQuery({
    queryKey: ['disponibilites-jour', { sfId, aujourdHui }] as const,
    enabled: confirmer === 'jour',
    queryFn: async () => {
      const { data, error } = await supabase.from('disponibilites').select('creneau, verrouille').eq('sf_id', sfId).eq('date', aujourdHui)
      if (error) throw error
      return (data ?? []) as { creneau: Creneau; verrouille: boolean }[]
    },
  })

  async function retirer(garderMatin: boolean) {
    setEnCours(true)
    const aRetirer = jour.filter((d) => !d.verrouille && !(garderMatin && d.creneau === 'matin')).map((d) => d.creneau)
    const { error } = aRetirer.length
      ? await supabase.from('disponibilites').delete().eq('sf_id', sfId).eq('date', aujourdHui).eq('verrouille', false).in('creneau', aRetirer)
      : { error: null }
    setEnCours(false)
    if (error) {
      toast.error(mapErrorToFrench(error))
      return
    }
    queryClient.invalidateQueries({ queryKey: ['disponibilites'] })
    queryClient.invalidateQueries({ queryKey: ['disponibilites-jour'] })
    setReponse(garderMatin ? 'matin' : 'non')
  }

  const garde = jour.filter((d) => d.verrouille && (reponse === 'non' || (reponse === 'matin' && d.creneau !== 'matin')))
  const creneaux = jour.map((d) => d.creneau)
  const aMatinEtAutre = creneaux.includes('matin') && creneaux.some((c) => c !== 'matin')

  let contenu: React.ReactNode
  if (confirmer === 'semaine') {
    contenu = reponse === 'oui'
      ? <p className="font-body text-scale-sm text-text-primary">Merci ma sage 💜 C'est noté pour la semaine.</p>
      : (
        <>
          <p className="font-body text-scale-sm text-text-primary">Tu confirmes tes créneaux de la semaine qui arrive ? Pour changer, touche les créneaux ci-dessous.</p>
          <Button size="sm" onClick={() => setReponse('oui')}>Je confirme</Button>
        </>
      )
  } else if (isLoading) {
    contenu = null
  } else if (reponse === 'oui') {
    contenu = <p className="font-body text-scale-sm text-text-primary">Merci ma sage 💜 C'est noté{creneaux.length ? ` : tu es dispo ${resumerJournee(creneaux)}` : ''}. Les demandes arrivent ici, dans ton appli.</p>
  } else if (reponse) {
    contenu = (
      <p className="font-body text-scale-sm text-text-primary">
        {reponse === 'matin' ? "C'est noté : dispo ce matin seulement." : "C'est noté, pas de dispo aujourd'hui."} Merci de nous avoir prévenus 💜
        {garde.length > 0 && ` Une patiente t'est déjà attribuée ${resumerJournee(garde.map((g) => g.creneau))} : préviens la coordinatrice si tu ne peux pas l'appeler.`}
      </p>
    )
  } else if (creneaux.length === 0) {
    contenu = <p className="font-body text-scale-sm text-text-primary">Tu n'as pas de créneau aujourd'hui. Si tu es dispo, coche-le ci-dessous 💜</p>
  } else {
    contenu = (
      <>
        <p className="font-body text-scale-sm text-text-primary">Aujourd'hui tu es dispo <strong>{resumerJournee(creneaux)}</strong>. Tu confirmes ?</p>
        <div className="flex flex-col gap-2">
          <Button size="sm" onClick={() => setReponse('oui')} disabled={enCours}>Oui, je confirme</Button>
          {aMatinEtAutre && <Button size="sm" variant="secondary" onClick={() => retirer(true)} disabled={enCours}>Ce matin seulement</Button>}
          <Button size="sm" variant="secondary" onClick={() => retirer(false)} disabled={enCours}>Pas dispo aujourd'hui</Button>
        </div>
      </>
    )
  }

  return (
    <div className="rounded-xl border border-brand-primary/30 bg-surface-lavender p-4 flex flex-col gap-3 relative">
      <button type="button" onClick={onFermer} aria-label="Fermer" className="absolute top-2 right-3 text-text-secondary text-lg leading-none min-h-[32px] min-w-[32px]">×</button>
      <p className="font-display font-bold text-scale-sm text-brand-primary">{confirmer === 'jour' ? 'Ta dispo du jour' : 'Tes dispos de la semaine'}</p>
      {contenu}
    </div>
  )
}
