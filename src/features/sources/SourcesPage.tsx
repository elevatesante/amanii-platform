import { useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Button, toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { TEXTE_CAMPAGNE } from './RedirectionWhatsappPage'

// Liens WhatsApp par source (Sophietall, 2026-09-24, migration 068) : un lien et un QR code
// par canal et par campagne, et le tableau de ce que chaque canal rapporte. Partagée entre
// admin et coordinatrice. Depuis le 05/10/2026, les liens et QR codes ouvrent WhatsApp
// directement (wa.me) : un relais app.amanii.chat/w/… s'ouvrait dans l'application Amanii
// sur les téléphones où elle est installée. Les anciens liens /w/… fonctionnent toujours.

const CAMPAGNES = [
  { cle: 'sage_femme', label: 'Parler à une sage-femme' },
  { cle: 'cycle', label: 'Calculer mon cycle' },
] as const

interface Source {
  code: string
  nom: string
  actif: boolean
}

interface StatSource {
  source: string
  campagne: string
  conversations: number
  demandes: number
  payees: number
  chiffre_affaires: number
}

const champClasses =
  'h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary'

// "Sage-femme Awa Koné" → "sage-femme-awa-kone"
function versCode(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
}

function useSources() {
  return useQuery({
    queryKey: ['sources-liens'],
    queryFn: async (): Promise<Source[]> => {
      const { data, error } = await supabase.from('sources_liens').select('code, nom, actif').order('created_at')
      if (error) throw new Error(mapErrorToFrench(error))
      return data as Source[]
    },
  })
}

function useNumeroLiens() {
  return useQuery({
    queryKey: ['config', 'whatsapp_numero_liens'],
    queryFn: async (): Promise<string | null> => {
      const { data } = await supabase.from('config').select('valeur').eq('cle', 'whatsapp_numero_liens').maybeSingle()
      return data?.valeur ?? null
    },
  })
}

export function SourcesPage() {
  const { data: sources } = useSources()
  const { data: numero } = useNumeroLiens()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Liens & sources</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Un lien WhatsApp par canal, pour savoir d'où viennent les patientes et ce que chaque canal rapporte. Chaque canal a deux liens : « parler à une sage-femme » et « calculer mon cycle ».
        </p>
        {numero && (
          <p className="font-body text-scale-xs text-text-hint mt-2">
            Les liens et QR codes ouvrent directement WhatsApp sur le +{numero}, avec le message déjà écrit. Si ce numéro change un jour, il faudra régénérer et repartager les QR codes.
          </p>
        )}
      </div>

      <StatsSources sources={sources ?? []} />

      <div className="flex flex-col gap-3">
        <p className="font-display font-bold text-scale-md text-text-primary">Les liens</p>
        {(sources ?? []).map((s) => <CarteSource key={s.code} source={s} numero={numero ?? null} />)}
      </div>

      <AjoutSource codesExistants={(sources ?? []).map((s) => s.code)} />
    </div>
  )
}

function CarteSource({ source, numero }: { source: Source; numero: string | null }) {
  const queryClient = useQueryClient()
  const basculer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('sources_liens').update({ actif: !source.actif }).eq('code', source.code)
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sources-liens'] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'La mise à jour a échoué.'),
  })

  async function copier(lien: string) {
    try {
      await navigator.clipboard.writeText(lien)
      toast.success('Lien copié')
    } catch {
      toast.error('Copie impossible : sélectionne le lien à la main.')
    }
  }

  async function telechargerQr(lien: string, campagne: string) {
    const dataUrl = await QRCode.toDataURL(lien, { width: 1024, margin: 2, color: { dark: '#5b2a86' } })
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `QR Amanii - ${source.nom} - ${campagne}.png`
    a.click()
  }

  return (
    <div className={`bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3 ${source.actif ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-body font-bold text-scale-sm text-text-primary">
          {source.nom} <span className="font-normal text-text-hint">· réf. {source.code}</span>
        </p>
        <Button size="sm" variant="ghost" onClick={() => basculer.mutate()}>
          {source.actif ? 'Désactiver' : 'Réactiver'}
        </Button>
      </div>
      {CAMPAGNES.map((c) => {
        const texte = `${TEXTE_CAMPAGNE[c.cle]} (réf. ${source.code})`
        const lien = numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texte)}` : ''
        if (!lien) return null
        return (
          <div key={c.cle} className="flex flex-wrap items-center gap-2">
            <span className="w-44 font-body text-scale-xs text-text-secondary">{c.label}</span>
            <code className="flex-1 min-w-0 break-all font-body text-scale-xs text-text-primary bg-surface-soft rounded px-2 py-1">{lien}</code>
            <Button size="sm" variant="secondary" onClick={() => copier(lien)}>📋 Copier</Button>
            <Button size="sm" variant="ghost" onClick={() => telechargerQr(lien, c.label)}>QR code</Button>
          </div>
        )
      })}
    </div>
  )
}

function AjoutSource({ codesExistants }: { codesExistants: string[] }) {
  const queryClient = useQueryClient()
  const [nom, setNom] = useState('')
  const code = versCode(nom)
  const dejaPris = codesExistants.includes(code)

  const ajouter = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('sources_liens').insert({ code, nom: nom.trim() })
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => {
      toast.success('Source ajoutée : ses deux liens sont prêts.')
      setNom('')
      return queryClient.invalidateQueries({ queryKey: ['sources-liens'] })
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "L'ajout a échoué."),
  })

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (code.length >= 2 && !dejaPris) ajouter.mutate() }}
      className="flex flex-col gap-2 p-4 rounded-lg bg-surface-soft"
    >
      <p className="font-body font-medium text-scale-sm text-text-primary">Ajouter une source</p>
      <p className="font-body text-scale-xs text-text-secondary">
        Un canal (Instagram, un flyer, une ONG partenaire…) ou une personne (ex. « Sage-femme Awa »).
      </p>
      <input className={champClasses} placeholder="Nom de la source" value={nom} onChange={(e) => setNom(e.target.value)} aria-label="Nom de la source" />
      {code && (
        <p className={`font-body text-scale-xs ${dejaPris ? 'text-error' : 'text-text-hint'}`}>
          {dejaPris ? 'Cette source existe déjà.' : `Référence : ${code}`}
        </p>
      )}
      <Button type="submit" size="sm" loading={ajouter.isPending} disabled={code.length < 2 || dejaPris}>Ajouter</Button>
    </form>
  )
}

const PERIODES = [
  { jours: 7, label: '7 jours' },
  { jours: 30, label: '30 jours' },
  { jours: 365, label: '12 mois' },
]

function StatsSources({ sources }: { sources: Source[] }) {
  const [jours, setJours] = useState(30)
  const debut = useMemo(() => {
    const d = new Date()
    d.setUTCHours(0, 0, 0, 0)
    d.setUTCDate(d.getUTCDate() - (jours - 1))
    return d.toISOString()
  }, [jours])

  const { data: stats } = useQuery({
    queryKey: ['stats-sources', debut],
    queryFn: async (): Promise<StatSource[]> => {
      const { data, error } = await supabase.rpc('stats_sources', { p_debut: debut })
      if (error) throw new Error(mapErrorToFrench(error))
      return data as StatSource[]
    },
  })

  const nomSource = (code: string) =>
    code === 'inconnue' ? 'Sans lien (ou avant le suivi)' : sources.find((s) => s.code === code)?.nom ?? code
  const nomCampagne = (c: string) => (c === 'cycle' ? 'Cycle' : c === 'sage_femme' ? 'Sage-femme' : '—')

  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display font-bold text-scale-md text-text-primary">Ce que rapporte chaque source</p>
        <select className={champClasses} value={jours} onChange={(e) => setJours(Number(e.target.value))} aria-label="Période">
          {PERIODES.map((p) => <option key={p.jours} value={p.jours}>{p.label}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full font-body text-scale-sm">
          <thead>
            <tr className="text-left text-text-secondary">
              <th className="py-1 font-medium">Source</th>
              <th className="py-1 font-medium">Campagne</th>
              <th className="py-1 font-medium text-right">Conversations</th>
              <th className="py-1 font-medium text-right">Demandes</th>
              <th className="py-1 font-medium text-right">Payées</th>
              <th className="py-1 font-medium text-right">Encaissé</th>
            </tr>
          </thead>
          <tbody>
            {(stats ?? []).map((s) => (
              <tr key={`${s.source}-${s.campagne}`} className="border-t border-border text-text-primary">
                <td className="py-2 pr-2">{nomSource(s.source)}</td>
                <td className="py-2 pr-2">{nomCampagne(s.campagne)}</td>
                <td className="py-2 text-right">{s.conversations}</td>
                <td className="py-2 text-right">{s.demandes}</td>
                <td className="py-2 text-right">{s.payees}</td>
                <td className="py-2 text-right">{Number(s.chiffre_affaires).toLocaleString('fr-FR')} F</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
