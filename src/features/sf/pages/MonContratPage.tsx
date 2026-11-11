import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Skeleton } from '@/components/ui'
import { useMonContrat, useSignerContrat, type ChampsSignature } from '@/features/contrats/useContrats'
import { ContratTexte } from '@/features/contrats/ContratTexte'
import { telechargerContratPdf, nomFichierContrat } from '@/features/contrats/pdfContrat'
import { formatDateSignature } from '@/features/contrats/texteContrat'

const CHAMPS: { cle: keyof ChampsSignature; libelle: string; type?: string }[] = [
  { cle: 'nom_complet', libelle: 'Nom et prénoms' },
  { cle: 'numero_ordre', libelle: "Numéro d'ordre" },
  { cle: 'experience', libelle: "Années d'expérience" },
  { cle: 'etablissement', libelle: "Établissement où vous exercez" },
  { cle: 'ville', libelle: 'Ville' },
  { cle: 'telephone', libelle: 'Téléphone', type: 'tel' },
]

export function MonContratPage() {
  const { data: contrat, isLoading } = useMonContrat()
  const signer = useSignerContrat()
  const [champs, setChamps] = useState<ChampsSignature>({
    nom_complet: '', numero_ordre: '', experience: '', etablissement: '', ville: '', telephone: '',
  })
  const [accepte, setAccepte] = useState(false)
  const [pdfEnCours, setPdfEnCours] = useState(false)

  const signe = !!contrat?.signe_le
  const complet = Object.values(champs).every((v) => v.trim() !== '')

  const telecharger = async () => {
    if (!contrat) return
    setPdfEnCours(true)
    try { await telechargerContratPdf(contrat, nomFichierContrat(contrat.nom_complet)) } finally { setPdfEnCours(false) }
  }

  if (isLoading) return <div className="pt-6"><Skeleton className="h-40 rounded-xl" /></div>

  return (
    <div className="pt-6 pb-8 flex flex-col gap-5">
      <Link to="/sf/profil" className="font-body text-scale-sm text-brand-primary">‹ Retour</Link>
      <h1 className="font-display font-bold text-scale-lg text-text-primary">Mon contrat</h1>

      {signe ? (
        <div className="rounded-xl border border-status-done/40 bg-status-done/10 p-4 flex flex-col gap-3">
          <p className="font-body text-scale-sm text-text-primary">
            ✓ Contrat signé le <strong>{formatDateSignature(contrat!.signe_le!)}</strong>. Merci !
          </p>
          <button
            type="button"
            onClick={telecharger}
            disabled={pdfEnCours}
            className="w-full py-2.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-sm disabled:opacity-60"
          >
            {pdfEnCours ? 'Préparation…' : 'Télécharger mon contrat (PDF)'}
          </button>
        </div>
      ) : (
        <p className="font-body text-scale-sm text-text-secondary">
          Lisez le contrat ci-dessous, remplissez vos informations, puis signez en bas de la page.
        </p>
      )}

      <div className="rounded-xl border border-border bg-surface-soft p-4">
        <ContratTexte infos={signe ? contrat! : { ...champs, signe_le: null }} />
      </div>

      {!signe && (
        <form
          className="rounded-xl border border-border p-4 flex flex-col gap-3"
          onSubmit={(e) => { e.preventDefault(); if (complet && accepte) signer.mutate(champs) }}
        >
          <p className="font-display font-bold text-scale-base text-text-primary">Vos informations</p>
          {CHAMPS.map(({ cle, libelle, type }) => (
            <label key={cle} className="flex flex-col gap-1 font-body text-scale-sm text-text-secondary">
              {libelle}
              <input
                type={type ?? 'text'}
                value={champs[cle]}
                onChange={(e) => setChamps((c) => ({ ...c, [cle]: e.target.value }))}
                className="rounded-lg border border-border px-3 py-2 text-text-primary bg-surface-base"
              />
            </label>
          ))}
          <label className="flex items-start gap-2 font-body text-scale-sm text-text-primary mt-1">
            <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-1" />
            J'ai lu le contrat et je l'accepte.
          </label>
          <button
            type="submit"
            disabled={!complet || !accepte || signer.isPending}
            className="w-full py-2.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-sm disabled:opacity-50"
          >
            {signer.isPending ? 'Signature…' : 'Je signe mon contrat'}
          </button>
        </form>
      )}
    </div>
  )
}

// Bandeau en haut de l'appli tant que le contrat n'est pas signé.
export function BandeauContrat() {
  const { data: contrat, isLoading } = useMonContrat()
  if (isLoading || contrat?.signe_le) return null
  return (
    <Link
      to="/sf/contrat"
      className="block mt-3 rounded-lg bg-surface-lavender border border-brand-primary/30 px-3 py-2 font-body text-scale-sm text-brand-primary"
    >
      📄 Votre nouveau contrat est prêt : <strong>le lire et le signer ›</strong>
    </Link>
  )
}
