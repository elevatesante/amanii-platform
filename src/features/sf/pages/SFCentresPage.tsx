import { useState } from 'react'
import { Skeleton } from '@/components/ui'
import { isSsuSaj } from '@/lib/utils'
import { useCentres, rechercherCentres } from '@/features/sf/hooks/useCentres'
import type { Centre } from '@/types/app'

// Annuaire des centres, consultable en dehors d'une consultation (Sophietall, 2026-10-29).
// Les SSSU-SAJ (centres pour les jeunes) remontent en premier, avec un cœur violet.

function lienCarte(c: Centre): string {
  if (c.carte) return c.carte
  const q = [c.nom, c.localite, c.ville, c.pays ?? "Côte d'Ivoire"].filter(Boolean).join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}

// Position exacte quand la cartographie donne des coordonnées GPS ou un plus code, sinon recherche par nom.
function positionExacte(c: Centre): boolean {
  return /query=(-?\d+\.\d+%2C-?\d+\.\d+|[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})/.test(c.carte ?? '')
}

function CarteCentre({ centre }: { centre: Centre }) {
  const ssuSaj = isSsuSaj(centre.nom)
  const tel = (centre.telephone ?? '').split(/[/,;]/)[0].replace(/[^\d+]/g, '')
  return (
    <li className={`rounded-xl border bg-surface-base p-4 ${ssuSaj ? 'border-brand-primary/40' : 'border-border'}`}>
      <p className="font-display font-bold text-scale-base text-text-primary">
        {ssuSaj && <span aria-label="Centre SSSU-SAJ">💜 </span>}
        {centre.nom}
      </p>
      {ssuSaj && (
        <p className="inline-block mt-1 mb-1 px-2 py-0.5 rounded-full bg-surface-lavender font-body text-scale-xs font-bold text-brand-primary">
          Centre pour les jeunes · consultation gratuite
        </p>
      )}
      <p className="font-body text-scale-sm text-text-secondary">
        {[centre.adresse, centre.localite, centre.ville].filter(Boolean).join(' · ')}
      </p>
      {centre.telephone && <p className="font-body text-scale-sm text-text-hint">{centre.telephone}</p>}
      <div className="flex gap-2 mt-3">
        <a
          href={lienCarte(centre)}
          target="_blank"
          rel="noopener noreferrer"
          className="h-10 px-4 inline-flex items-center rounded-lg bg-brand-primary text-white font-body text-scale-sm font-bold"
        >
          📍 {positionExacte(centre) ? 'Voir la position exacte' : 'Voir sur la carte'}
        </a>
        {tel && (
          <a
            href={`tel:${tel}`}
            className="h-10 px-4 inline-flex items-center rounded-lg border border-border text-text-primary font-body text-scale-sm font-medium"
          >
            Appeler
          </a>
        )}
      </div>
    </li>
  )
}

export function SFCentresPage() {
  const { centres, isLoading } = useCentres()
  const [query, setQuery] = useState('')
  // Bouton « Seulement les SSU-SAJ » (Sophietall, 2026-11-05) : sans recherche, il liste
  // tous les SSU-SAJ ; avec une recherche, il ne garde que les SSU-SAJ de cette zone.
  const [seulementSaj, setSeulementSaj] = useState(false)
  const ssuSaj = centres.filter(c => isSsuSaj(c.nom))
  const base = seulementSaj ? ssuSaj : centres
  const trouves = query.trim()
    ? rechercherCentres(base, query)
    : seulementSaj ? [...ssuSaj].sort((a, b) => (a.localite ?? a.ville).localeCompare(b.localite ?? b.ville, 'fr')) : []
  const nbSsuSaj = ssuSaj.length

  return (
    <div className="px-4 py-5 flex flex-col gap-4">
      <div>
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Centres de santé</h1>
        <p className="font-body text-scale-sm text-text-secondary mt-1">
          Tapez une ville ou une commune. Les centres 💜 sont proposés en premier.
        </p>
      </div>

      <div className="rounded-xl bg-surface-lavender p-4">
        <p className="font-display font-bold text-scale-base text-brand-primary">💜 Les SSSU-SAJ, centres pour les jeunes</p>
        <p className="font-body text-scale-sm text-text-primary mt-1">
          Centres de santé publics pour les adolescents et les jeunes, partout en Côte d'Ivoire (programme national PNSSU-SAJ du ministère de la Santé).
        </p>
        <ul className="font-body text-scale-sm text-text-primary mt-2 flex flex-col gap-1">
          <li>✅ <b>Consultation gratuite</b> pour les jeunes (médicaments ou analyses parfois payants)</li>
          <li>📍 Position sur la carte pour chaque centre, à envoyer à la patiente</li>
        </ul>
      </div>

      <input
        type="search"
        placeholder="Ville, commune ou nom du centre…"
        value={query}
        onChange={e => setQuery(e.target.value)}
        className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-[16px] text-text-primary focus:outline-none focus:border-brand-primary"
      />

      <button
        type="button"
        onClick={() => setSeulementSaj(v => !v)}
        aria-pressed={seulementSaj}
        className={`self-start h-10 px-4 rounded-full border font-body text-scale-sm font-medium ${seulementSaj ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-brand-primary border-brand-primary/40'}`}
      >
        💜 Seulement les SSU-SAJ{seulementSaj ? ' ✓' : ''}
      </button>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton height={88} className="rounded-xl" />
          <Skeleton height={88} className="rounded-xl" />
        </div>
      ) : centres.length === 0 ? (
        <p className="font-body text-scale-sm text-text-secondary">
          Les centres de santé seront disponibles dès votre prochaine connexion.
        </p>
      ) : !query.trim() && !seulementSaj ? (
        <p className="font-body text-scale-sm text-text-secondary">
          {centres.length} centres, dont {nbSsuSaj} centres SSSU-SAJ 💜 pour les jeunes dans tout le pays.
        </p>
      ) : trouves.length === 0 ? (
        <p className="font-body text-scale-sm text-text-secondary">
          {seulementSaj ? `Aucun SSU-SAJ trouvé pour « ${query.trim()} ». Enlève le filtre 💜 pour voir les autres centres.` : `Aucun centre trouvé pour « ${query.trim()} ».`}
        </p>
      ) : (
        <>
          <p className="font-body text-scale-sm text-text-secondary">
            {trouves.length} {seulementSaj ? 'SSU-SAJ' : `centre${trouves.length > 1 ? 's' : ''}`}
          </p>
          <ul className="flex flex-col gap-3">
            {trouves.slice(0, seulementSaj ? 200 : 60).map(c => <CarteCentre key={c.id} centre={c} />)}
          </ul>
        </>
      )}
    </div>
  )
}
