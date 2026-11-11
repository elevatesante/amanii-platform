import { useEffect, useRef, useState } from 'react'
import { Button, toast } from '@/components/ui'
import { useEnvoyerVocal } from '@/features/admin/hooks/useAdminWhatsappConversations'
import { DUREE_MAX_S, demarrerEnregistrement, formaterDuree, type Enregistreur, type Vocal } from '@/lib/enregistrementVocal'

// Répondre à une patiente par vocal (Sophietall, 2026-11-05 : admin et coordinatrices
// seulement — cet écran n'est ouvert qu'à elles). Enregistrer → réécouter → envoyer.

type Etat = { etape: 'repos' } | { etape: 'enregistre'; debut: number } | { etape: 'apercu'; vocal: Vocal; url: string }

export function BoutonVocal({ tel, onOuvert }: { tel: string; onOuvert: (ouvert: boolean) => void }) {
  const [etat, setEtat] = useState<Etat>({ etape: 'repos' })
  const [secondes, setSecondes] = useState(0)
  const enregistreur = useRef<Enregistreur | null>(null)
  const envoyer = useEnvoyerVocal()
  const envoiEnCours = useRef(false)

  useEffect(() => onOuvert(etat.etape !== 'repos'), [etat.etape, onOuvert])

  async function arreter() {
    const e = enregistreur.current
    enregistreur.current = null
    if (!e) return
    try {
      const vocal = await e.arreter()
      setEtat({ etape: 'apercu', vocal, url: URL.createObjectURL(vocal.blob) })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "L'enregistrement a échoué.")
      setEtat({ etape: 'repos' })
    }
  }

  // Chrono + arrêt automatique à 2 minutes.
  useEffect(() => {
    if (etat.etape !== 'enregistre') return
    const id = setInterval(() => {
      const s = (Date.now() - etat.debut) / 1000
      setSecondes(s)
      if (s >= DUREE_MAX_S) void arreter()
    }, 250)
    return () => clearInterval(id)
  }, [etat])

  // Quitter la conversation pendant un enregistrement : on coupe le micro.
  useEffect(() => () => { enregistreur.current?.annuler(); onOuvert(false) }, [onOuvert])
  useEffect(() => {
    if (etat.etape !== 'apercu') return
    return () => URL.revokeObjectURL(etat.url)
  }, [etat])

  async function commencer() {
    try {
      enregistreur.current = await demarrerEnregistrement()
      setSecondes(0)
      setEtat({ etape: 'enregistre', debut: Date.now() })
    } catch (err) {
      const refus = err instanceof DOMException && err.name === 'NotAllowedError'
      toast.error(refus ? "Autorise l'accès au micro pour enregistrer un vocal." : err instanceof Error ? err.message : "Le micro n'a pas pu s'ouvrir.")
    }
  }

  function annuler() {
    enregistreur.current?.annuler()
    enregistreur.current = null
    setEtat({ etape: 'repos' })
  }

  function envoyerVocal() {
    if (etat.etape !== 'apercu' || envoiEnCours.current) return
    envoiEnCours.current = true
    envoyer.mutate(
      { tel, blob: etat.vocal.blob, contentType: etat.vocal.contentType, dureeS: etat.vocal.dureeS },
      {
        onSuccess: () => { setEtat({ etape: 'repos' }); toast.success('Vocal envoyé') },
        onSettled: () => { envoiEnCours.current = false },
      },
    )
  }

  if (etat.etape === 'repos') {
    return (
      <button
        type="button"
        onClick={commencer}
        aria-label="Enregistrer un vocal"
        title="Enregistrer un vocal"
        className="shrink-0 w-11 h-11 rounded-full border border-border bg-white text-xl flex items-center justify-center hover:border-brand-primary"
      >
        🎤
      </button>
    )
  }

  if (etat.etape === 'enregistre') {
    return (
      <div className="flex-1 flex items-center gap-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg">
        <span className="w-3 h-3 rounded-full bg-red-600 animate-pulse" aria-hidden />
        <span className="font-body text-scale-sm text-text-primary tabular-nums">
          {formaterDuree(secondes)} / {formaterDuree(DUREE_MAX_S)}
        </span>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" size="sm" onClick={annuler}>Annuler</Button>
          <Button variant="primary" size="sm" onClick={() => void arreter()}>Terminer</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col gap-2 px-3 py-2 bg-white border border-border rounded-lg">
      <audio src={etat.url} controls className="w-full h-10" />
      <div className="flex gap-2 justify-end">
        <Button variant="secondary" size="sm" onClick={annuler} disabled={envoyer.isPending}>Supprimer</Button>
        <Button variant="primary" size="sm" onClick={envoyerVocal} disabled={envoyer.isPending}>
          {envoyer.isPending ? 'Envoi…' : `Envoyer le vocal (${formaterDuree(etat.vocal.dureeS)})`}
        </Button>
      </div>
    </div>
  )
}
