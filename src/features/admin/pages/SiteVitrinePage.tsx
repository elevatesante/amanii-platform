import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState } from '@/components/ui'
import {
  useEnvoyerNotificationSite,
  useMarquerMessageSiteTraite,
  useMessagesSite,
  useNotificationsSite,
} from '@/features/admin/hooks/useSiteVitrine'

// Site vitrine amanii.chat (projet amanii-site, migration 074) :
//   - « Messages » : formulaire « Restons en contact » du site ;
//   - « Notifications » : envoi d'une notification à toutes les visiteuses qui ont installé
//     l'appli du site et accepté les notifications (anonymes, sans numéro).

type Onglet = 'messages' | 'notifications'

const CHAMP =
  'w-full px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary'

const LIENS_SITE: { url: string; label: string }[] = [
  { url: '/', label: 'Accueil' },
  { url: '/qui-sommes-nous/', label: 'Qui sommes-nous' },
  { url: '/temoignages/', label: 'Témoignages' },
  { url: '/entreprises/', label: 'Entreprises' },
  { url: '/contact/', label: 'Contact' },
  { url: 'https://wa.me/2250585233233?text=Je%20veux%20parler%20%C3%A0%20une%20sage-femme', label: 'WhatsApp (parler à une sage-femme)' },
]

function dateCourte(iso: string) {
  return format(parseISO(iso), "d MMM yyyy 'à' HH:mm", { locale: fr })
}

function lienWhatsapp(telephone: string) {
  let chiffres = telephone.replace(/\D/g, '')
  if (chiffres.length === 10) chiffres = `225${chiffres}`
  return `https://wa.me/${chiffres}`
}

function OngletMessages() {
  const { data: messages, isLoading } = useMessagesSite()
  const marquer = useMarquerMessageSiteTraite()
  const [voirTraites, setVoirTraites] = useState(false)

  const liste = (messages ?? []).filter((m) => voirTraites || !m.traite)
  const nbATraiter = (messages ?? []).filter((m) => !m.traite).length

  if (isLoading) return <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-body text-scale-sm text-text-secondary">
          {nbATraiter} message{nbATraiter > 1 ? 's' : ''} à traiter
        </p>
        <label className="ml-auto flex items-center gap-2 font-body text-scale-sm text-text-secondary">
          <input type="checkbox" checked={voirTraites} onChange={(e) => setVoirTraites(e.target.checked)} />
          Afficher aussi les messages traités
        </label>
      </div>

      {liste.length === 0 ? (
        <EmptyState
          title={voirTraites ? 'Aucun message pour l’instant' : 'Aucun message à traiter'}
          description="Les messages envoyés depuis la page Contact du site amanii.chat apparaîtront ici."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {liste.map((m) => (
            <article
              key={m.id}
              className={`flex flex-col gap-3 bg-surface-base border rounded-lg shadow-level-1 p-4 ${m.traite ? 'border-border opacity-70' : 'border-brand-primary/40'}`}
            >
              <div>
                <p className="font-display font-bold text-scale-md text-text-primary">{m.nom}</p>
                <p className="font-body text-scale-xs text-text-hint">{dateCourte(m.createdAt)}</p>
              </div>
              <div className="flex flex-col gap-1 font-body text-scale-sm">
                <a href={lienWhatsapp(m.telephone)} target="_blank" rel="noreferrer" className="text-brand-primary font-medium hover:underline">
                  {m.telephone} (WhatsApp)
                </a>
                {m.email && (
                  <a href={`mailto:${m.email}`} className="text-brand-primary hover:underline break-all">
                    {m.email}
                  </a>
                )}
              </div>
              {m.message ? (
                <p className="font-body text-scale-sm text-text-primary whitespace-pre-wrap">{m.message}</p>
              ) : (
                <p className="font-body text-scale-sm text-text-hint italic">Pas de message, juste une demande de contact.</p>
              )}
              <button
                type="button"
                onClick={() => marquer.mutate({ id: m.id, traite: !m.traite })}
                disabled={marquer.isPending}
                className={`mt-auto self-start px-3 py-1.5 rounded-lg font-body text-scale-sm transition-colors disabled:opacity-50 ${
                  m.traite
                    ? 'border border-border text-text-secondary hover:bg-surface-lavender'
                    : 'bg-brand-primary text-white hover:opacity-90'
                }`}
              >
                {m.traite ? 'Remettre à traiter' : 'Marquer comme traité'}
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function OngletNotifications() {
  const { data, isLoading } = useNotificationsSite()
  const envoyer = useEnvoyerNotificationSite()
  const [titre, setTitre] = useState('')
  const [corps, setCorps] = useState('')
  const [url, setUrl] = useState('/')
  const [confirmation, setConfirmation] = useState(false)

  const nbAbonnees = data?.nbAbonnees ?? 0
  const valide = titre.trim().length > 0 && titre.length <= 80 && corps.trim().length > 0 && corps.length <= 300

  function soumettre(e: React.FormEvent) {
    e.preventDefault()
    if (!valide) return
    if (!confirmation) {
      setConfirmation(true)
      return
    }
    envoyer.mutate(
      { titre: titre.trim(), corps: corps.trim(), url },
      {
        onSuccess: () => {
          setTitre('')
          setCorps('')
          setUrl('/')
        },
        onSettled: () => setConfirmation(false),
      },
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form onSubmit={soumettre} className="flex flex-col gap-4 bg-surface-base border border-border rounded-lg shadow-level-1 p-5">
        <div>
          <h2 className="font-display font-bold text-scale-md text-text-primary">Envoyer une notification</h2>
          <p className="font-body text-scale-sm text-text-secondary mt-1">
            {isLoading ? 'Chargement…' : (
              <>
                <span className="font-bold text-brand-primary">{nbAbonnees}</span> téléphone{nbAbonnees > 1 ? 's' : ''} abonné{nbAbonnees > 1 ? 's' : ''} aux
                notifications du site.
              </>
            )}
          </p>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-body text-scale-sm font-medium text-text-primary">Titre ({titre.length}/80)</span>
          <input className={CHAMP} value={titre} maxLength={80} onChange={(e) => { setTitre(e.target.value); setConfirmation(false) }} placeholder="📅 Atelier ce samedi à Cocody" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-body text-scale-sm font-medium text-text-primary">Message ({corps.length}/300)</span>
          <textarea className={CHAMP} rows={4} value={corps} maxLength={300} onChange={(e) => { setCorps(e.target.value); setConfirmation(false) }} placeholder="« Mes règles, parlons-en » avec nos sages-femmes. Places limitées 💜" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-body text-scale-sm font-medium text-text-primary">Quand elle touche la notification, ouvrir…</span>
          <select className={CHAMP} value={url} onChange={(e) => setUrl(e.target.value)}>
            {LIENS_SITE.map((l) => <option key={l.url} value={l.url}>{l.label}</option>)}
          </select>
        </label>

        {/* Aperçu */}
        {(titre || corps) && (
          <div className="flex gap-3 rounded-2xl bg-surface-lavender p-3">
            <div className="h-9 w-9 shrink-0 rounded-lg bg-brand-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-body text-scale-xs text-text-hint">AMANII · aperçu</p>
              <p className="font-body text-scale-sm font-bold text-text-primary">{titre || 'Titre'}</p>
              <p className="font-body text-scale-sm text-text-secondary">{corps || 'Message'}</p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={!valide || envoyer.isPending || nbAbonnees === 0}
          className={`px-4 py-2.5 rounded-lg font-body text-scale-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed ${confirmation ? 'bg-error' : 'bg-brand-primary'}`}
        >
          {envoyer.isPending
            ? 'Envoi en cours…'
            : confirmation
              ? `Confirmer l’envoi à ${nbAbonnees} téléphone${nbAbonnees > 1 ? 's' : ''}`
              : 'Envoyer la notification'}
        </button>
        {nbAbonnees === 0 && !isLoading && (
          <p className="font-body text-scale-xs text-text-hint">Personne n’est encore abonné : l’envoi sera possible dès la première abonnée.</p>
        )}
      </form>

      <div className="flex flex-col gap-3">
        <h2 className="font-display font-bold text-scale-md text-text-primary">Déjà envoyées</h2>
        {(data?.historique.length ?? 0) === 0 ? (
          <p className="font-body text-scale-sm text-text-secondary">Aucune notification envoyée pour l’instant.</p>
        ) : (
          data?.historique.map((n) => (
            <article key={n.id} className="bg-surface-base border border-border rounded-lg p-4">
              <p className="font-body text-scale-xs text-text-hint">
                {dateCourte(n.createdAt)} · reçue par {n.nbRecues} / {n.nbDestinataires}
              </p>
              <p className="font-body text-scale-sm font-bold text-text-primary mt-1">{n.titre}</p>
              <p className="font-body text-scale-sm text-text-secondary">{n.corps}</p>
            </article>
          ))
        )}
      </div>
    </div>
  )
}

export function SiteVitrinePage() {
  const [onglet, setOnglet] = useState<Onglet>('messages')

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Site & appli patientes</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Messages reçus par le formulaire de contact du site amanii.chat, et notifications envoyées aux patientes qui ont installé l’appli.
        </p>
      </div>

      <div className="flex rounded-lg border border-border overflow-hidden self-start" role="tablist">
        {([
          ['messages', 'Messages du site'],
          ['notifications', 'Notifications'],
        ] as [Onglet, string][]).map(([cle, label]) => (
          <button
            key={cle}
            type="button"
            role="tab"
            aria-selected={onglet === cle}
            onClick={() => setOnglet(cle)}
            className={`px-4 py-2 font-body text-scale-sm transition-colors ${
              onglet === cle ? 'bg-brand-primary text-white' : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {onglet === 'messages' ? <OngletMessages /> : <OngletNotifications />}
    </div>
  )
}
