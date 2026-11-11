import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useAvisSignales, useTraiterAvisSignale, type AvisSignale, type NiveauAvisSignale } from '@/features/admin/hooks/useAvisSignales'

// Avis signalés par le bot (Sophietall, 2026-10-17) : mitigés, négatifs, graves — en tête de la
// page Avis patientes, avec un circuit Nouveau → En cours → Traité (note obligatoire pour
// clôturer). Visible par l'admin et les coordinatrices ; la sage-femme n'y a jamais accès.

const NIVEAUX: Record<NiveauAvisSignale, { label: string; classe: string }> = {
  grave: { label: '🚨 Grave', classe: 'bg-error text-white' },
  negatif: { label: 'Négatif', classe: 'bg-error/10 text-error' },
  mitige: { label: 'Mitigé', classe: 'bg-surface-lavender text-brand-primary' },
}

function CarteAvis({ avis }: { avis: AvisSignale }) {
  const traiter = useTraiterAvisSignale()
  const [note, setNote] = useState('')
  const [cloture, setCloture] = useState(false)
  const niveau = NIVEAUX[avis.niveau]

  return (
    <div className={`bg-surface-base border rounded-lg shadow-level-1 p-4 flex flex-col gap-2 ${avis.niveau === 'mitige' ? 'border-border' : 'border-error'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex px-2 py-0.5 rounded-full font-body text-scale-xs font-bold ${niveau.classe}`}>{niveau.label}</span>
        {avis.statut === 'en_cours' && (
          <span className="inline-flex px-2 py-0.5 rounded-full bg-surface-lavender text-text-secondary font-body text-scale-xs">En cours</span>
        )}
        <span className="ml-auto font-body text-scale-xs text-text-hint">
          {format(parseISO(avis.createdAt), "d MMM 'à' HH'h'mm", { locale: fr })}
        </span>
      </div>
      <p className="font-body font-medium text-scale-sm text-text-primary">{avis.resume}</p>
      <p className="font-body text-scale-sm text-text-secondary whitespace-pre-line">« {avis.texte} »</p>
      <p className="font-body text-scale-xs text-text-secondary">
        Sage-femme : {avis.sfNom ?? 'consultation non retrouvée'}
      </p>

      {cloture ? (
        <div className="flex flex-col gap-2 mt-1">
          <textarea
            className="w-full min-h-[64px] px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            placeholder="Qu'est-ce qui a été fait ? (ex. échange avec la sage-femme le 18/10)"
            value={note}
            onChange={e => setNote(e.target.value)}
            aria-label="Note de traitement"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!note.trim() || traiter.isPending}
              onClick={() => traiter.mutate({ id: avis.id, statut: 'traite', note })}
              className="px-2.5 py-1 rounded-lg bg-brand-primary text-white font-body text-scale-xs font-bold disabled:opacity-50"
            >
              Clôturer
            </button>
            <button type="button" onClick={() => setCloture(false)} className="px-2.5 py-1 font-body text-scale-xs text-text-hint">
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 mt-1">
          {avis.statut === 'nouveau' && (
            <button
              type="button"
              disabled={traiter.isPending}
              onClick={() => traiter.mutate({ id: avis.id, statut: 'en_cours' })}
              className="px-2.5 py-1 rounded-lg bg-surface-lavender text-brand-primary hover:bg-brand-primary hover:text-white font-body text-scale-xs font-bold transition-colors disabled:opacity-50"
            >
              Je m'en occupe
            </button>
          )}
          <button
            type="button"
            onClick={() => setCloture(true)}
            className="px-2.5 py-1 rounded-lg bg-surface-lavender text-brand-primary hover:bg-brand-primary hover:text-white font-body text-scale-xs font-bold transition-colors"
          >
            Marquer comme traité
          </button>
        </div>
      )}
    </div>
  )
}

export function AvisSignalesSection() {
  const { data: avis, isLoading } = useAvisSignales()
  const [voirTraites, setVoirTraites] = useState(false)
  if (isLoading || !avis) return null

  const ouverts = avis.filter(a => a.statut !== 'traite')
  const traites = avis.filter(a => a.statut === 'traite')
  // Graves d'abord, puis négatifs, puis mitigés ; les plus récents en premier dans chaque niveau.
  const ordre: NiveauAvisSignale[] = ['grave', 'negatif', 'mitige']
  ouverts.sort((a, b) => ordre.indexOf(a.niveau) - ordre.indexOf(b.niveau) || b.createdAt.localeCompare(a.createdAt))

  return (
    <section className="flex flex-col gap-3" aria-labelledby="avis-signales-titre">
      <div className="flex items-baseline gap-2">
        <h2 id="avis-signales-titre" className="font-display font-bold text-scale-md text-text-primary">
          Avis signalés à traiter
        </h2>
        <span className="font-body text-scale-sm text-text-secondary">({ouverts.length})</span>
      </div>
      <p className="font-body text-scale-xs text-text-hint">
        Retours mitigés, négatifs ou graves repérés par le bot. Vous recevez une notification à chaque nouveau signalement. La sage-femme concernée n'en est pas informée.
      </p>
      {ouverts.length === 0 ? (
        <p className="font-body text-scale-sm text-text-secondary">Aucun avis à traiter 💜</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {ouverts.map(a => <CarteAvis key={a.id} avis={a} />)}
        </div>
      )}
      {traites.length > 0 && (
        <div>
          <button type="button" onClick={() => setVoirTraites(v => !v)} className="font-body text-scale-xs text-brand-primary font-bold">
            {voirTraites ? 'Masquer' : 'Voir'} les {traites.length} avis traités
          </button>
          {voirTraites && (
            <ul className="mt-2 flex flex-col gap-2">
              {traites.map(a => (
                <li key={a.id} className="font-body text-scale-xs text-text-secondary">
                  {format(parseISO(a.createdAt), 'd MMM', { locale: fr })} · {NIVEAUX[a.niveau].label} · {a.resume}
                  {a.noteTraitement && <span className="text-text-hint"> — {a.noteTraitement}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
