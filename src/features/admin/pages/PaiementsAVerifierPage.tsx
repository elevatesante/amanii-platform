import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, EmptyState } from '@/components/ui'
import {
  usePaiementsAVerifier, useValiderPaiement, type PaiementAVerifier,
} from '@/features/admin/hooks/usePaiementsAVerifier'

// Vérification manuelle des paiements Wave (Sophietall, 2026-09-24), en attendant l'API
// Wave : partagée entre coordinatrice et admin (même page sur les deux routes). Aucune
// capture d'écran demandée à la patiente : on rapproche le numéro qui a payé de la liste
// des paiements reçus dans Wave Business.

const LIBELLES_SERVICE: Record<PaiementAVerifier['service'], string> = {
  conseil: '🩺 Conseil (15 min)',
  ecoute: '💜 Écoute (30 min)',
  echange: '💜 Échange (20 min)',
  cycle_1_mois: '🌸 Suivi du cycle · 1 mois',
  cycle_3_mois: '🌸 Suivi du cycle · 3 mois',
}

function ilYa(iso: string): string {
  return `il y a ${formatDistanceToNowStrict(parseISO(iso), { locale: fr })}`
}

function formatTel(tel: string): string {
  const chiffres = tel.replace(/\D/g, '')
  return chiffres.length === 10 ? chiffres.replace(/(\d{2})(?=\d)/g, '$1 ') : tel
}

export function PaiementsAVerifierPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display font-bold text-scale-lg text-text-primary">Paiements à vérifier</h1>
      <SectionPaiementsAVerifier />
    </div>
  )
}

// Aussi affichée en haut de « Paiements patientes » côté admin : une seule page pour les
// paiements (Sophietall, 2026-10-25 : « trop de fenêtres »).
export function SectionPaiementsAVerifier() {
  const { data, isLoading } = usePaiementsAVerifier()
  const aVerifier = (data ?? []).filter((p) => p.statut === 'a_verifier')
  const enAttente = (data ?? []).filter((p) => p.statut === 'en_attente')

  return (
    <div className="flex flex-col gap-4">
      <p className="font-body text-scale-sm text-text-secondary">
        Ces patientes disent avoir payé par Wave. Ouvre Wave Business, retrouve un paiement du bon montant venant du numéro indiqué, puis clique sur « Paiement reçu ». La demande part alors dans la file d'attente, la patiente est prévenue sur WhatsApp, et la ligne disparaît d'ici.
      </p>

      {isLoading ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : aVerifier.length === 0 ? (
        <EmptyState title="Aucun paiement à vérifier" description="Tu recevras une notification dès qu'une patiente dit avoir payé." />
      ) : (
        <div className="flex flex-col gap-3">
          {aVerifier.map((p) => <CartePaiement key={p.id} paiement={p} />)}
        </div>
      )}

      {enAttente.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <p className="font-display font-bold text-scale-md text-text-primary">Liens envoyés, paiement pas encore signalé ({enAttente.length})</p>
          <p className="font-body text-scale-xs text-text-hint">
            Le lien a été envoyé mais la patiente n'a pas encore écrit « c'est payé ». Si tu vois pourtant son paiement dans Wave Business, tu peux le valider ici.
          </p>
          {enAttente.map((p) => <CartePaiement key={p.id} paiement={p} discrete />)}
        </div>
      )}
    </div>
  )
}

function CartePaiement({ paiement: p, discrete = false }: { paiement: PaiementAVerifier; discrete?: boolean }) {
  const valider = useValiderPaiement()
  const numeroPayeur = p.telPaiement ?? p.tel

  return (
    <div className={`bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3 ${discrete ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display font-bold text-scale-md text-text-primary">
          {LIBELLES_SERVICE[p.service]} · {p.montant.toLocaleString('fr-FR')} F
          {p.tarif === 'carte_jeune' && (
            <span className="ml-2 inline-flex px-2 py-0.5 rounded-full bg-brand-primary/10 text-brand-primary font-body text-scale-xs font-bold align-middle">
              Carte Jeune · 1re fois
            </span>
          )}
        </p>
        <span className="font-body text-scale-xs text-text-hint">
          {p.declarePayeAt ? `Paiement signalé ${ilYa(p.declarePayeAt)}` : `Lien envoyé ${ilYa(p.createdAt)}`}
        </span>
      </div>

      <div className="font-body text-scale-sm text-text-primary flex flex-col gap-1">
        <p>À chercher dans Wave Business : <span className="font-bold">{formatTel(numeroPayeur)}</span>{p.telPaiement && ' (un proche a payé)'}</p>
        {p.telPaiement && <p className="text-text-secondary">Numéro WhatsApp de la patiente : {formatTel(p.tel)}</p>}
        {p.motif && <p className="text-text-secondary">Motif : {p.motif}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="success" loading={valider.isPending} onClick={() => valider.mutate({ id: p.id, recu: true })}>
          ✅ Paiement reçu
        </Button>
        {!discrete && (
          <Button size="sm" variant="ghost" disabled={valider.isPending} onClick={() => valider.mutate({ id: p.id, recu: false })}>
            ❌ Paiement introuvable
          </Button>
        )}
      </div>
    </div>
  )
}
