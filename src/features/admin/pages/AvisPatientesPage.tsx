import { useMemo, useState } from 'react'
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  subMonths, startOfYear, endOfYear, parseISO, format,
} from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState } from '@/components/ui'
import { useAdminConsultations } from '@/features/admin/hooks/useAdminConsultations'
import { useMarquerAvisTraite } from '@/features/admin/hooks/useMarquerAvisTraite'
import { AvisSignalesSection } from '@/features/admin/components/AvisSignalesSection'
import type { AdminConsultation } from '@/features/admin/types'
import { SERVICE_PATIENTE_LABELS } from '@/features/coordination/types'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'

// Repérage heuristique des avis à vérifier en priorité (suivi qualité) — liste volontairement
// restreinte à des tournures sans ambiguïté pour éviter les faux positifs (ex. "pas mal" ne
// doit pas matcher "mal"). Un avis non repéré ici peut quand même être négatif : c'est une
// aide au tri, pas une classification fiable, d'où le badge "à vérifier" plutôt que "négatif".
const MOTS_CLES_A_VERIFIER = [
  'pas content', 'pas satisfait', 'insatisfait', 'mecontent',
  'mauvais', 'mauvaise', 'nul', 'horrible', 'decevant', 'decu', 'decue',
  'sans reponse', 'aucune reponse', 'na pas repondu', 'na pas appele', 'pas appele',
  'raccroche', 'impoli', 'impolie', 'desagreable', 'pas professionnel',
  'trop long', 'tres long', 'longtemps a attendre',
]

function normaliserPourRecherche(texte: string): string {
  return texte.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

function estAVerifier(reponse: string): boolean {
  const t = normaliserPourRecherche(reponse)
  return MOTS_CLES_A_VERIFIER.some(mot => t.includes(mot))
}

// Réponses brutes des patientes au message de satisfaction post-consultation
// (rapports_conseil.satisfaction_reponse, capturé par api/whatsapp/webhook.ts). Réutilise
// useAdminConsultations plutôt qu'une requête dédiée — pas de coût réseau supplémentaire,
// react-query dédoublonne si la page Consultations a déjà chargé les mêmes données.
// Accessible à la fois à l'admin et à la coordination (même page, même route reuse que
// WhatsappConversationsPage) : demandé par Sophietall le 2026-08-28, jusque-là cette
// réponse n'était visible que dans une infobulle sur la page Consultations (admin).
// Filtre période + filtre SF + export CSV/Excel ajoutés le 2026-09-01 pour permettre un
// vrai suivi qualité (même pattern de filtre période que ConsultationsPage.tsx).

type Periode = 'tout' | 'jour' | 'semaine' | 'mois' | '3mois' | 'annee' | 'personnalisee'

const PERIOD_LABELS: Record<Periode, string> = {
  tout: 'Tout le temps',
  jour: "Aujourd'hui",
  semaine: 'Cette semaine',
  mois: 'Ce mois-ci',
  '3mois': '3 derniers mois',
  annee: 'Cette année',
  personnalisee: 'Personnalisée',
}
const PERIOD_KEYS = Object.keys(PERIOD_LABELS) as Periode[]

function getPeriodDates(
  periode: Periode,
  dateDebut: string,
  dateFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  switch (periode) {
    case 'tout':
      return { start: null, end: null }
    case 'jour':
      return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() }
    case 'semaine':
      return { start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), end: endOfWeek(now, { weekStartsOn: 1 }).toISOString() }
    case 'mois':
      return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() }
    case '3mois':
      return { start: subMonths(now, 3).toISOString(), end: now.toISOString() }
    case 'annee':
      return { start: startOfYear(now).toISOString(), end: endOfYear(now).toISOString() }
    case 'personnalisee':
      if (dateDebut && dateFin) {
        return { start: parseISO(dateDebut + 'T00:00:00').toISOString(), end: parseISO(dateFin + 'T23:59:59').toISOString() }
      }
      if (dateDebut) return { start: parseISO(dateDebut + 'T00:00:00').toISOString(), end: null }
      if (dateFin) return { start: null, end: parseISO(dateFin + 'T23:59:59').toISOString() }
      return { start: null, end: null }
  }
}

const EXPORT_HEADERS = ['ID consultation', 'Date de consultation', 'Sage-femme', 'Service', 'Avis patiente', 'À vérifier', 'Traité']

function buildExportRows(avis: AdminConsultation[]): (string | number)[][] {
  return avis.map(c => [
    c.identifiantUnique,
    format(parseISO(c.heureArriveePatiente), 'dd/MM/yyyy HH:mm', { locale: fr }),
    `${c.sfPrenom} ${c.sfNom}`.trim(),
    c.urgence ? 'Urgence (gratuit)' : c.servicePatiente ? SERVICE_PATIENTE_LABELS[c.servicePatiente] : '',
    c.satisfactionReponse ?? '',
    estAVerifier(c.satisfactionReponse ?? '') ? 'Oui' : '',
    c.avisTraiteAt ? 'Oui' : '',
  ])
}

function nomSf(c: AdminConsultation): string {
  return `${c.sfPrenom} ${c.sfNom}`.trim()
}

type FiltreEtat = 'tout' | 'a_traiter' | 'traites'

export function AvisPatientesPage() {
  const [periode, setPeriode] = useState<Periode>('mois')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [filterSf, setFilterSf] = useState('')
  const [filterEtat, setFilterEtat] = useState<FiltreEtat>('tout')

  const { start, end } = useMemo(() => getPeriodDates(periode, dateDebut, dateFin), [periode, dateDebut, dateFin])
  const { data: consultations, isLoading } = useAdminConsultations({ dateDebut: start, dateFin: end })
  const marquerTraite = useMarquerAvisTraite()

  const toutesConsultations = consultations ?? []

  // Liste des SF qui ont au moins un avis sur la période — plus utile qu'afficher
  // toutes les SF (dont certaines n'auraient jamais de retour, encombrant le menu).
  const sfOptions = useMemo(() => {
    const names = new Set<string>()
    toutesConsultations.forEach(c => {
      if (c.satisfactionReponse?.trim() && (c.sfPrenom || c.sfNom)) names.add(nomSf(c))
    })
    return Array.from(names).sort()
  }, [toutesConsultations])

  // Filtre SF appliqué avant de dériver avis + taux de réponse, pour que les deux
  // reflètent bien la SF sélectionnée (et pas seulement la liste de cartes).
  const consultationsSf = filterSf
    ? toutesConsultations.filter(c => nomSf(c) === filterSf)
    : toutesConsultations

  // Avis à vérifier en priorité (mots-clés) et non traités remontent en tête ; à
  // l'intérieur de chaque groupe, les plus récents d'abord.
  const avisPeriode = consultationsSf
    .filter(c => c.satisfactionReponse && c.satisfactionReponse.trim() !== '')
    .sort((a, b) => {
      const prioriteA = !a.avisTraiteAt && estAVerifier(a.satisfactionReponse ?? '') ? 0 : a.avisTraiteAt ? 2 : 1
      const prioriteB = !b.avisTraiteAt && estAVerifier(b.satisfactionReponse ?? '') ? 0 : b.avisTraiteAt ? 2 : 1
      if (prioriteA !== prioriteB) return prioriteA - prioriteB
      return b.heureArriveePatiente.localeCompare(a.heureArriveePatiente)
    })

  const nbAVerifier = avisPeriode.filter(c => !c.avisTraiteAt && estAVerifier(c.satisfactionReponse ?? '')).length

  const avis = avisPeriode.filter(c => {
    if (filterEtat === 'a_traiter') return !c.avisTraiteAt
    if (filterEtat === 'traites') return !!c.avisTraiteAt
    return true
  })

  const nbEnvoyes = consultationsSf.filter(c => c.canal === 'whatsapp' && c.notifiePostConsultationAt).length
  const tauxReponse = nbEnvoyes > 0 ? Math.round((avisPeriode.length / nbEnvoyes) * 100) : null

  // Répartition par SF — calculée sur toute la période (pas sur le filtre SF, sinon elle
  // n'affiche plus qu'une seule ligne dès qu'une SF est sélectionnée).
  const repartitionParSf = useMemo(() => {
    const counts: Record<string, number> = {}
    toutesConsultations.forEach(c => {
      if (!c.satisfactionReponse?.trim()) return
      const nom = nomSf(c)
      if (!nom) return
      counts[nom] = (counts[nom] ?? 0) + 1
    })
    return Object.entries(counts).sort(([, a], [, b]) => b - a)
  }, [toutesConsultations])

  function handleExport(type: 'csv' | 'excel') {
    const filenameBase = `amanii-avis-patientes-${format(new Date(), 'yyyy-MM-dd')}`
    const rows = buildExportRows(avis)
    if (type === 'csv') exportToCsv(EXPORT_HEADERS, rows, filenameBase)
    else exportToExcel(EXPORT_HEADERS, rows, filenameBase, 'Avis patientes')
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Avis patientes</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Réponses des patientes au message envoyé après chaque consultation ("Comment ça s'est passé avec la sage-femme ?").
        </p>
      </div>

      <AvisSignalesSection />

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          value={periode}
          onChange={e => {
            setPeriode(e.target.value as Periode)
            setDateDebut('')
            setDateFin('')
          }}
          aria-label="Filtrer par période"
        >
          {PERIOD_KEYS.map(key => (
            <option key={key} value={key}>{PERIOD_LABELS[key]}</option>
          ))}
        </select>

        {periode === 'personnalisee' && (
          <>
            <input
              type="date"
              className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              value={dateDebut}
              onChange={e => setDateDebut(e.target.value)}
              aria-label="Date de début"
              placeholder="Du…"
            />
            <input
              type="date"
              className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              value={dateFin}
              onChange={e => setDateFin(e.target.value)}
              aria-label="Date de fin"
              placeholder="Au…"
            />
          </>
        )}

        <select
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          value={filterSf}
          onChange={e => setFilterSf(e.target.value)}
          aria-label="Filtrer par sage-femme"
        >
          <option value="">Toutes les sages-femmes</option>
          {sfOptions.map(nom => (
            <option key={nom} value={nom}>{nom}</option>
          ))}
        </select>

        <div className="flex rounded-lg border border-border overflow-hidden" role="group" aria-label="Filtrer par état de traitement">
          {([
            ['tout', 'Tous'],
            ['a_traiter', 'À traiter'],
            ['traites', 'Traités'],
          ] as [FiltreEtat, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterEtat(key)}
              className={`px-3 py-2 font-body text-scale-sm transition-colors ${
                filterEtat === key
                  ? 'bg-brand-primary text-white'
                  : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
              }`}
              aria-pressed={filterEtat === key}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex gap-2 ml-auto">
          <button
            onClick={() => handleExport('csv')}
            disabled={isLoading || avis.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Exporter CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={isLoading || avis.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Exporter Excel
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : avisPeriode.length === 0 ? (
        <EmptyState
          title="Aucun avis pour cette période"
          description="Les réponses des patientes au message de satisfaction post-consultation apparaîtront ici."
        />
      ) : avis.length === 0 ? (
        <EmptyState
          title="Aucun avis pour ce filtre"
          description="Change le filtre « À traiter / Traités » ci-dessus pour voir les autres avis de la période."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-body text-scale-sm text-text-secondary">
              {avisPeriode.length} avis collecté{avisPeriode.length > 1 ? 's' : ''}
            </p>
            {nbAVerifier > 0 && (
              <p className="font-body text-scale-sm font-bold text-error">
                · {nbAVerifier} à vérifier en priorité
              </p>
            )}
            {tauxReponse !== null && (
              <p className="font-body text-scale-sm text-text-hint">
                · {tauxReponse}% de taux de réponse ({avisPeriode.length} avis / {nbEnvoyes} messages envoyés)
              </p>
            )}
          </div>

          {/* Répartition par SF — repère rapide pour le suivi qualité, sans filtrer */}
          {!filterSf && repartitionParSf.length > 1 && (
            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4">
              <h2 className="font-display font-bold text-scale-sm text-text-primary mb-3">Avis par sage-femme (période sélectionnée)</h2>
              <div className="flex flex-wrap gap-x-6 gap-y-1.5">
                {repartitionParSf.map(([nom, count]) => (
                  <button
                    key={nom}
                    type="button"
                    onClick={() => setFilterSf(nom)}
                    className="font-body text-scale-sm text-text-secondary hover:text-brand-primary transition-colors"
                    title="Filtrer sur cette sage-femme"
                  >
                    {nom} <span className="font-bold text-brand-primary">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {avis.map(c => {
              const aVerifier = !c.avisTraiteAt && estAVerifier(c.satisfactionReponse ?? '')
              const rapportId = c.rapportId
              return (
                <div
                  key={c.id}
                  className={`bg-surface-base border rounded-lg shadow-level-1 p-4 flex flex-col gap-2 ${
                    aVerifier ? 'border-error' : 'border-border'
                  } ${c.avisTraiteAt ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-body font-medium text-scale-sm text-text-primary">{c.identifiantUnique}</span>
                    <span className="font-body text-scale-xs text-text-hint">
                      {format(parseISO(c.heureArriveePatiente), 'd MMM yyyy', { locale: fr })}
                    </span>
                  </div>
                  {aVerifier && (
                    <span className="self-start inline-flex px-2 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs font-bold">
                      ⚠️ à vérifier
                    </span>
                  )}
                  <p className="font-body text-scale-sm text-text-primary italic">"{c.satisfactionReponse}"</p>
                  <p className="font-body text-scale-xs text-text-secondary">
                    {nomSf(c) || '—'}
                    {c.servicePatiente && ` · ${SERVICE_PATIENTE_LABELS[c.servicePatiente]}`}
                  </p>
                  {rapportId && (
                    <button
                      type="button"
                      onClick={() => marquerTraite.mutate({ rapportId, traite: !c.avisTraiteAt })}
                      disabled={marquerTraite.isPending}
                      className={`self-start mt-1 px-2.5 py-1 rounded-lg font-body text-scale-xs font-bold transition-colors disabled:opacity-50 ${
                        c.avisTraiteAt
                          ? 'text-text-hint hover:text-text-secondary'
                          : 'bg-surface-lavender text-brand-primary hover:bg-brand-primary hover:text-white'
                      }`}
                    >
                      {c.avisTraiteAt ? '✓ Traité — annuler' : 'Marquer comme traité'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
