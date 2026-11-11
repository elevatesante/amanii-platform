import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'

// Photos, audios et vidéos envoyés par la patiente sur WhatsApp (migration 079, Sophietall
// 2026-10-18). Bucket privé : chaque fichier est ouvert par un lien signé valable 1 h. La
// RLS limite l'accès à l'admin, aux coordinatrices et à la sage-femme à qui la demande est
// proposée ou confiée — un appel sans droit renvoie simplement une liste vide.

interface MediaPatiente {
  id: string
  type: 'image' | 'audio' | 'video' | 'autre'
  contentType: string
  legende: string | null
  createdAt: string
  url: string | null
}

const DUREE_LIEN_S = 3600

function useMediasPatiente(filtre: { demandeId?: string | null; tel?: string | null }) {
  const { demandeId, tel } = filtre
  return useQuery({
    queryKey: ['medias_patientes', { demandeId, tel }] as const,
    enabled: !!(demandeId || tel),
    staleTime: 5 * 60_000, // < durée des liens signés
    queryFn: async (): Promise<MediaPatiente[]> => {
      let requete = supabase
        .from('medias_patientes')
        .select('id, type, content_type, storage_path, legende, created_at')
        .order('created_at', { ascending: true })
        .limit(50)
      requete = demandeId ? requete.eq('demande_id', demandeId) : requete.eq('tel', tel as string)
      const { data, error } = await requete
      if (error) throw error
      if (!data || data.length === 0) return []

      const { data: liens } = await supabase.storage
        .from('medias-patientes')
        .createSignedUrls(data.map(m => m.storage_path as string), DUREE_LIEN_S)
      const urlParChemin = new Map((liens ?? []).map(l => [l.path, l.signedUrl]))

      return data.map(m => ({
        id: m.id as string,
        type: m.type as MediaPatiente['type'],
        contentType: m.content_type as string,
        legende: m.legende as string | null,
        createdAt: m.created_at as string,
        url: urlParChemin.get(m.storage_path as string) ?? null,
      }))
    },
  })
}

function Media({ media }: { media: MediaPatiente }) {
  if (!media.url) {
    return <p className="font-body text-scale-xs text-text-hint">Fichier indisponible</p>
  }
  // Les vocaux WhatsApp sont en OGG/Opus : certains anciens iPhone ne savent pas les lire
  // dans la page, d'où le lien « Ouvrir » toujours présent en secours.
  return (
    <div className="flex flex-col gap-1">
      {media.type === 'image' && (
        <a href={media.url} target="_blank" rel="noreferrer">
          <img src={media.url} alt="Photo envoyée par la patiente" className="max-h-48 rounded-lg border border-border object-contain" />
        </a>
      )}
      {media.type === 'audio' && <audio controls preload="none" src={media.url} className="w-full max-w-xs" />}
      {media.type === 'video' && <video controls preload="none" src={media.url} className="max-h-48 rounded-lg border border-border" />}
      <div className="flex items-center gap-2 font-body text-scale-xs text-text-hint">
        <span>{format(parseISO(media.createdAt), "d MMM 'à' HH'h'mm", { locale: fr })}</span>
        <a href={media.url} target="_blank" rel="noreferrer" className="text-brand-primary font-medium">
          Ouvrir
        </a>
      </div>
      {media.legende && <p className="font-body text-scale-xs text-text-secondary italic">« {media.legende} »</p>}
    </div>
  )
}

export function MediasPatiente({ demandeId, tel, titre = 'Photos et audios envoyés' }: {
  demandeId?: string | null
  tel?: string | null
  titre?: string
}) {
  const { data: medias } = useMediasPatiente({ demandeId, tel })
  if (!medias || medias.length === 0) return null

  return (
    <div className="flex flex-col gap-2 bg-surface-lavender rounded-xl px-4 py-3">
      <p className="font-body text-scale-sm text-brand-primary font-medium">
        {titre} ({medias.length})
      </p>
      <div className="flex flex-col gap-3">
        {medias.map(m => <Media key={m.id} media={m} />)}
      </div>
    </div>
  )
}
