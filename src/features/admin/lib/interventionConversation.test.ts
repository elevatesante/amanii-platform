import { describe, expect, it } from 'vitest'
import { interventionPour } from './interventionConversation'
import type { AdminWhatsappConversation } from '@/features/admin/types'

function conv(partiel: Partial<AdminWhatsappConversation>): AdminWhatsappConversation {
  return {
    tel: '0700000001',
    messages: [],
    demandeId: null,
    demandeIdentifiant: null,
    demandeStatut: null,
    paiementAVerifier: false,
    statut: 'bot',
    assigneeId: null,
    assignedAt: null,
    updatedAt: '2026-10-22T10:00:00Z',
    createdAt: '2026-10-22T09:00:00Z',
    ...partiel,
  }
}

describe('interventionPour', () => {
  it("rien à faire quand le bot gère", () => {
    expect(interventionPour(conv({ messages: [{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Salut' }] }), '/admin', 'moi')).toBeNull()
  })

  it('vocal sans texte : à écouter', () => {
    const i = interventionPour(conv({
      statut: 'a_prendre_en_charge',
      messages: [{ role: 'user', content: '[🎤 Audio envoyé, sans texte]' }, { role: 'assistant', content: 'Ton vocal est bien reçu 💜' }],
    }), '/admin', 'moi')
    expect(i?.cle).toBe('media')
    expect(i?.titre).toContain('Vocal')
  })

  it("demande pas encore attribuée : lien vers la file d'attente", () => {
    const i = interventionPour(conv({ statut: 'a_prendre_en_charge', demandeId: 'd1', demandeStatut: 'a_faire', messages: [{ role: 'assistant', content: 'Ta demande est enregistrée' }] }), '/coordination', 'moi')
    expect(i?.cle).toBe('demande_a_attribuer')
    expect(i?.lien?.chemin).toBe('/coordination/file-attente?demande=d1')
  })

  it('demande acceptée par une sage-femme : rien à faire', () => {
    expect(interventionPour(conv({ statut: 'a_prendre_en_charge', demandeId: 'd1', demandeStatut: 'accepte', messages: [{ role: 'assistant', content: 'ok' }] }), '/admin', 'moi')).toBeNull()
  })

  it("sage-femme qui n'a pas appelé : le plus urgent", () => {
    const i = interventionPour(conv({
      statut: 'a_prendre_en_charge', demandeId: 'd1', demandeStatut: 'accepte',
      messages: [{ role: 'user', content: 'non' }, { role: 'assistant', content: "Merci de nous le dire 💜 Une coordinatrice s'en occupe tout de suite." }],
    }), '/admin', 'moi')
    expect(i?.cle).toBe('sf_pas_appele')
    expect(i?.priorite).toBe(0)
  })

  it('prise en main et la patiente a écrit : attend ta réponse', () => {
    const i = interventionPour(conv({ statut: 'assignee', assigneeId: 'moi', messages: [{ role: 'assistant', content: 'Coucou' }, { role: 'user', content: 'Merci' }] }), '/admin', 'moi')
    expect(i?.cle).toBe('attend_reponse')
    expect(i?.titre).toContain('ta réponse')
  })

  it('paiement déclaré : à vérifier', () => {
    expect(interventionPour(conv({ paiementAVerifier: true }), '/admin', 'moi')?.cle).toBe('paiement')
  })
})
