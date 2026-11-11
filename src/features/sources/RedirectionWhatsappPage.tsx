import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

// Page publique des liens par source (migration 068) : app.amanii.chat/w/<code> et
// /w/<code>/cycle. Redirige vers WhatsApp avec un message pré-rempli terminé par
// « (réf. <code>) », que le bot lit pour savoir d'où vient la patiente. Passer par cette
// page plutôt que par un lien wa.me direct permet de changer de numéro sans réimprimer
// les affiches ni republier les liens.

export const TEXTE_CAMPAGNE = {
  sage_femme: 'Je veux parler à une sage-femme',
  cycle: 'Je veux calculer mon cycle',
} as const

export function RedirectionWhatsappPage({ campagne }: { campagne: keyof typeof TEXTE_CAMPAGNE }) {
  const { code = '' } = useParams()
  const [erreur, setErreur] = useState(false)

  useEffect(() => {
    supabase.rpc('lien_whatsapp', { p_code: code }).then(({ data, error }) => {
      const lien = data as { numero: string | null; code: string | null } | null
      if (error || !lien?.numero) {
        setErreur(true)
        return
      }
      const texte = lien.code ? `${TEXTE_CAMPAGNE[campagne]} (réf. ${lien.code})` : TEXTE_CAMPAGNE[campagne]
      window.location.replace(`https://wa.me/${lien.numero}?text=${encodeURIComponent(texte)}`)
    })
  }, [code, campagne])

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-soft p-6">
      <p className="font-body text-scale-md text-text-primary text-center">
        {erreur ? 'Ce lien ne fonctionne pas pour le moment. Réessaie un peu plus tard 💜' : 'Ouverture de WhatsApp… 💜'}
      </p>
    </div>
  )
}
