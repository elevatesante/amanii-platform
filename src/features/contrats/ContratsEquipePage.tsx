import { useState } from 'react'
import { Skeleton } from '@/components/ui'
import { useSagesFemmes } from '@/features/coordination/hooks/useSagesFemmes'
import { lienWhatsapp } from '@/features/coordination/lib/suivisEcheance'
import { useContratsEquipe, useMarquerContrat, type ContratSf } from './useContrats'
import { telechargerContratPdf, nomFichierContrat } from './pdfContrat'
import { PERIODE_LIBELLE, formatDateSignature } from './texteContrat'
import type { SageFemme } from '@/features/coordination/types'

// Contrats des sages-femmes (Sophietall, 2026-10-26) : la coordinatrice envoie les messages
// pré-écrits depuis son WhatsApp, puis coche elle-même « envoyé » / « PDF partagé ».
// La signature, elle, se voit toute seule (la SF signe dans son appli).

function messageASigner(sf: SageFemme) {
  return `Bonjour Madame ${sf.nom} 💜\n\nVotre nouveau contrat Amanii (${PERIODE_LIBELLE}) est prêt. Ouvrez l'appli Amanii : en haut de l'écran, touchez « Votre nouveau contrat est prêt ». Lisez-le, remplissez vos informations et signez en bas de la page.\n\nMerci !`
}

function messagePdf(sf: SageFemme) {
  return `Merci Madame ${sf.nom}, votre contrat Amanii est bien signé 💜\n\nVous le retrouvez à tout moment dans l'appli : onglet Profil, puis « Mon contrat », bouton « Télécharger mon contrat (PDF) ».`
}

function dateCourte(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function Coche({ label, date, onChange, disabled }: { label: string; date: string | null; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 font-body text-scale-sm ${disabled ? 'text-text-hint' : 'text-text-primary'}`}>
      <input type="checkbox" checked={!!date} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4" />
      {label}{date && <span className="text-text-hint text-scale-xs">({dateCourte(date)})</span>}
    </label>
  )
}

function LigneSf({ sf, contrat }: { sf: SageFemme; contrat: ContratSf | undefined }) {
  const marquer = useMarquerContrat()
  const [pdfEnCours, setPdfEnCours] = useState(false)
  const signe = !!contrat?.signe_le

  const telecharger = async () => {
    if (!contrat) return
    setPdfEnCours(true)
    try { await telechargerContratPdf(contrat, nomFichierContrat(contrat.nom_complet)) } finally { setPdfEnCours(false) }
  }

  return (
    <div className="rounded-xl border border-border bg-surface-base p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="font-display font-bold text-scale-base text-text-primary">{sf.nom} {sf.prenom}</p>
        {signe ? (
          <span className="px-2 py-0.5 rounded-full bg-status-done/15 text-status-done font-body font-medium text-scale-xs">
            ✓ Signé le {formatDateSignature(contrat!.signe_le!)}
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-status-todo/15 text-status-todo font-body font-medium text-scale-xs">
            Pas encore signé
          </span>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {/* Étape 1 : message pour signer */}
        <div className="flex flex-col gap-2 rounded-lg bg-surface-soft p-3">
          <p className="font-body font-semibold text-scale-xs text-text-secondary uppercase tracking-wide">1. Demander la signature</p>
          {sf.contact ? (
            <a
              href={lienWhatsapp(sf.contact, messageASigner(sf))}
              target="_blank"
              rel="noopener noreferrer"
              className="text-center py-1.5 rounded-lg border border-brand-primary text-brand-primary font-body font-medium text-scale-xs hover:bg-surface-lavender"
            >
              📲 Ouvrir le message WhatsApp
            </a>
          ) : (
            <p className="font-body text-scale-xs text-text-hint">Pas de numéro dans l'annuaire</p>
          )}
          <Coche
            label="Message envoyé"
            date={contrat?.message_envoye_le ?? null}
            onChange={(fait) => marquer.mutate({ sfId: sf.id, champ: 'message_envoye_le', fait })}
          />
        </div>

        {/* Étape 2 : PDF signé */}
        <div className="flex flex-col gap-2 rounded-lg bg-surface-soft p-3">
          <p className="font-body font-semibold text-scale-xs text-text-secondary uppercase tracking-wide">2. Partager le PDF signé</p>
          {signe ? (
            <div className="flex gap-2">
              {sf.contact && (
                <a
                  href={lienWhatsapp(sf.contact, messagePdf(sf))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 text-center py-1.5 rounded-lg border border-brand-primary text-brand-primary font-body font-medium text-scale-xs hover:bg-surface-lavender"
                >
                  📲 Message
                </a>
              )}
              <button
                type="button"
                onClick={telecharger}
                disabled={pdfEnCours}
                className="flex-1 py-1.5 rounded-lg border border-border text-text-secondary font-body font-medium text-scale-xs hover:bg-surface-lavender disabled:opacity-60"
              >
                {pdfEnCours ? '…' : '⬇ PDF'}
              </button>
            </div>
          ) : (
            <p className="font-body text-scale-xs text-text-hint">Disponible quand elle aura signé</p>
          )}
          <Coche
            label="PDF partagé"
            date={contrat?.pdf_partage_le ?? null}
            disabled={!signe}
            onChange={(fait) => marquer.mutate({ sfId: sf.id, champ: 'pdf_partage_le', fait })}
          />
        </div>
      </div>
    </div>
  )
}

export function ContratsEquipePage() {
  const { data: sfs = [], isLoading } = useSagesFemmes()
  const { data: contrats = [], isLoading: chargeContrats } = useContratsEquipe()
  const actives = sfs.filter((s) => s.actif)
  const parSf = new Map(contrats.map((c) => [c.sf_id, c]))
  const nbSignes = actives.filter((s) => parSf.get(s.id)?.signe_le).length

  // Pas encore signé d'abord, puis par nom.
  const triees = [...actives].sort((a, b) => {
    const sa = parSf.get(a.id)?.signe_le ? 1 : 0
    const sb = parSf.get(b.id)?.signe_le ? 1 : 0
    return sa - sb || a.nom.localeCompare(b.nom)
  })

  return (
    <div className="flex flex-col gap-4 max-w-4xl">
      <div>
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Contrats sages-femmes</h1>
        <p className="font-body text-scale-sm text-text-secondary mt-1">
          Contrat {PERIODE_LIBELLE} · <strong>{nbSignes}/{actives.length}</strong> signés.
          La sage-femme signe dans son appli ; le message s'ouvre dans votre WhatsApp, vous pouvez le modifier avant d'envoyer.
        </p>
      </div>
      {isLoading || chargeContrats ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : (
        triees.map((sf) => <LigneSf key={sf.id} sf={sf} contrat={parSf.get(sf.id)} />)
      )}
    </div>
  )
}
