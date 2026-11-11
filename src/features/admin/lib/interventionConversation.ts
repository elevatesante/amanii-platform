import type { AdminWhatsappConversation, WhatsappMessage } from '@/features/admin/types'

// « Par où commencer ? » (Sophietall, 2026-10-22) : le statut « à prendre en charge »
// regroupait des situations qui ne demandent pas du tout la même action (vocal à écouter,
// demande à attribuer, sage-femme qui n'a pas appelé…). On en déduit ici, à partir de la
// conversation, la raison précise et quoi faire, pour la page Conversations chatbot.

export interface Intervention {
  cle: 'sf_pas_appele' | 'paiement' | 'media' | 'attend_reponse' | 'demande_a_attribuer' | 'a_verifier'
  titre: string
  etapes: string[]
  // 0 = le plus urgent
  priorite: number
  lien?: { libelle: string; chemin: string }
}

// Texte envoyé par le webhook quand la patiente répond « non » à « As-tu pu échanger avec
// la sage-femme ? » (traiterReponseSfContactee, api/whatsapp/webhook.ts).
const MARQUEUR_SF_PAS_APPELE = "Une coordinatrice s'en occupe tout de suite"
// Message enregistré pour un fichier seul (repondreMediaSansTexte, api/whatsapp/webhook.ts).
const MEDIA_SANS_TEXTE_RE = /^\[(.+) envoyée?s?, sans texte\]$/

export function texteMessage(m: WhatsappMessage): string {
  if (typeof m.content === 'string') return m.content
  return m.content
    .filter(b => b.type === 'text' && b.text)
    .map(b => b.text)
    .join('\n')
}

// Urgence signalée par le bot (outil signaler_urgence). Depuis le 2026-11-02 (Sophietall),
// plus aucune consultation d'urgence n'est créée dans la file : on affiche seulement un logo
// alarme sur la conversation. Les appels d'outil sont gardés dans l'historique enregistré.
export function urgenceSignalee(conv: AdminWhatsappConversation): boolean {
  return conv.messages.some(m =>
    m.role === 'assistant' && Array.isArray(m.content)
    && m.content.some(b => b.type === 'tool_use' && b.name === 'signaler_urgence'),
  )
}

function messagesVisibles(conv: AdminWhatsappConversation): WhatsappMessage[] {
  return conv.messages.filter(m => texteMessage(m).trim() !== '')
}

function libelleMedia(description: string): { titre: string; verbe: string } {
  if (/audio/i.test(description)) return { titre: '🎤 Vocal à écouter', verbe: 'Écoute le vocal' }
  if (/vid[ée]o/i.test(description)) return { titre: '🎬 Vidéo à regarder', verbe: 'Regarde la vidéo' }
  if (/photo/i.test(description)) return { titre: '📷 Photo à regarder', verbe: 'Regarde la photo' }
  return { titre: '📎 Fichier à ouvrir', verbe: 'Ouvre le fichier' }
}

export function interventionPour(
  conv: AdminWhatsappConversation,
  base: '/admin' | '/coordination',
  moiId: string | undefined,
): Intervention | null {
  const visibles = messagesVisibles(conv)
  const dernier = visibles[visibles.length - 1]
  const dernierPatiente = [...visibles].reverse().find(m => m.role === 'user')
  const priseEnMain = conv.statut === 'assignee' || conv.statut === 'en_cours'
  const lienFile = conv.demandeId
    ? { libelle: "Ouvrir dans la file d'attente", chemin: `${base}/file-attente?demande=${conv.demandeId}` }
    : undefined

  if (conv.statut === 'a_prendre_en_charge' && dernier?.role === 'assistant' && texteMessage(dernier).includes(MARQUEUR_SF_PAS_APPELE)) {
    return {
      cle: 'sf_pas_appele',
      titre: "⚠️ La sage-femme ne l'a pas appelée",
      etapes: [
        'Relance tout de suite la sage-femme assignée (ou attribue la demande à une autre).',
        'Prends la main pour rassurer la patiente si besoin.',
        'Quand c\'est réglé : clique sur « ✓ C\'est traité ».',
      ],
      priorite: 0,
      lien: lienFile,
    }
  }

  if (conv.paiementAVerifier) {
    return {
      cle: 'paiement',
      titre: '💳 Paiement à vérifier',
      etapes: [
        'Vérifie dans Wave Business que les 2 000 F sont bien arrivés.',
        "Clique sur « Reçu dans Wave » ci-dessous : la demande part dans la file d'attente et la conversation sort de « À traiter » toute seule.",
      ],
      priorite: 1,
      lien: base === '/admin' ? undefined : { libelle: 'Ouvrir les paiements à vérifier', chemin: `${base}/paiements-a-verifier` },
    }
  }

  if (priseEnMain && dernier?.role === 'user') {
    const parMoi = conv.assigneeId === moiId
    return {
      cle: 'attend_reponse',
      titre: parMoi ? '✍️ Elle attend ta réponse' : '✍️ Elle attend une réponse (prise en main par une autre personne)',
      etapes: [
        'Réponds-lui dans la zone en bas.',
        'Quand c\'est fini : « Rendre au bot » pour que le bot reprenne, ou « Terminer ».',
      ],
      priorite: 1,
    }
  }

  const media = dernierPatiente ? MEDIA_SANS_TEXTE_RE.exec(texteMessage(dernierPatiente).trim()) : null
  if (conv.statut === 'a_prendre_en_charge' && media) {
    const { titre, verbe } = libelleMedia(media[1])
    return {
      cle: 'media',
      titre,
      etapes: [
        `${verbe} juste en dessous (le bot ne sait pas le faire).`,
        'Si elle a besoin d\'une réponse : « Prendre la main » puis réponds-lui.',
        'Quand c\'est réglé : clique sur « ✓ C\'est traité ».',
      ],
      priorite: 2,
    }
  }

  if (conv.demandeStatut === 'a_faire') {
    return {
      cle: 'demande_a_attribuer',
      titre: '👩🏾‍⚕️ Demande à attribuer à une sage-femme',
      etapes: [
        "Ouvre la file d'attente et attribue la demande à une sage-femme disponible.",
        "Rien à faire dans la conversation : elle sortira de « À traiter » toute seule une fois la demande attribuée.",
      ],
      priorite: 2,
      lien: lienFile,
    }
  }

  const demandeSuivie = conv.demandeStatut === 'en_attente_sf' || conv.demandeStatut === 'accepte' || conv.demandeStatut === 'en_cours'
  if (conv.statut === 'a_prendre_en_charge' && !demandeSuivie) {
    return {
      cle: 'a_verifier',
      titre: '👀 À vérifier',
      etapes: [
        "Lis la fin de la conversation pour voir ce qu'elle attend.",
        'Si elle a besoin d\'une réponse : « Prendre la main ». Sinon, ou quand c\'est réglé : « ✓ C\'est traité ».',
      ],
      priorite: 3,
      lien: lienFile,
    }
  }

  return null
}

// Ce qui se passe quand il n'y a rien à faire — affiché à la place de la consigne.
export function etatSansIntervention(conv: AdminWhatsappConversation): string {
  if (conv.demandeStatut === 'en_attente_sf') return 'Demande envoyée aux sages-femmes, en attente de leur réponse.'
  if (conv.demandeStatut === 'accepte' || conv.demandeStatut === 'en_cours') return 'Une sage-femme s\'occupe de la patiente.'
  if (conv.statut === 'terminee') return 'Conversation terminée.'
  if (conv.statut === 'assignee' || conv.statut === 'en_cours') return 'Prise en main : le bot ne répond pas tant que tu ne le lui rends pas.'
  return 'Le bot gère la conversation, rien à faire.'
}
