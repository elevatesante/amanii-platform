import { describe, it, expect } from 'vitest'
import { echeance, estAbandonne, libelleEcheance, messageRecontact, messageSage, lienWhatsapp } from './suivisEcheance'
import type { Suivi } from '../types'

const MAINTENANT = new Date('2026-10-19T10:00:00')

function suivi(partiel: Partial<Suivi>): Suivi {
  return {
    id: 's1',
    rapport_conseil_id: 'r1',
    tel: '0707070707',
    date_suivi_suggeree: null,
    sf_initiale: { id: 'sf1', nom: 'Traoré', prenom: 'Mariam' },
    sf_assignee: null,
    statut: 'a_attribuer',
    created_at: '2026-10-01T09:00:00Z',
    date_consultation: '2026-10-01T09:00:00Z',
    notes_sf: null,
    service: null,
    ...partiel,
  }
}

describe('echeance', () => {
  it('compte les jours de retard', () => {
    const e = echeance(suivi({ date_suivi_suggeree: '2026-10-12' }), MAINTENANT)
    expect(e).toEqual({ groupe: 'retard', jours: 7 })
    expect(libelleEcheance(e)).toBe('En retard de 7 jours')
  })
  it("reconnaît aujourd'hui, demain et sans date", () => {
    expect(echeance(suivi({ date_suivi_suggeree: '2026-10-19' }), MAINTENANT).groupe).toBe('aujourdhui')
    expect(libelleEcheance(echeance(suivi({ date_suivi_suggeree: '2026-10-20' }), MAINTENANT))).toBe('Demain')
    expect(echeance(suivi({}), MAINTENANT)).toEqual({ groupe: 'sans_date', jours: 18 })
  })
})

describe('rappel réservé sur la prochaine dispo', () => {
  it('prend la date réservée plutôt que la date demandée', () => {
    const s = suivi({ date_suivi_suggeree: '2026-10-12', rappel_prevu_le: '2026-10-21' })
    expect(echeance(s, MAINTENANT)).toEqual({ groupe: 'avenir', jours: 2 })
    expect(messageRecontact(s, MAINTENANT)).toContain('on refait le point le 21 octobre')
  })
})

describe('estAbandonne', () => {
  it("laisse de côté les suivis ouverts d'avant août", () => {
    expect(estAbandonne(suivi({ date_consultation: '2026-07-28T10:00:00Z' }))).toBe(true)
    expect(estAbandonne(suivi({ date_consultation: '2026-08-01T10:00:00Z' }))).toBe(false)
    expect(estAbandonne(suivi({ date_consultation: '2026-07-28T10:00:00Z', statut: 'realise' }))).toBe(false)
  })
})

describe('messageRecontact', () => {
  it('nomme la sage par son nom, jamais son prénom, et s\'excuse du retard', () => {
    const m = messageRecontact(suivi({ date_suivi_suggeree: '2026-10-12' }), MAINTENANT)
    expect(m).toContain("la sage N'guessan")
    expect(m).not.toContain('Mariam')
    expect(m).toContain('le 12 octobre, pardon pour le retard')
    expect(m).toContain('Le 1 octobre, tu as échangé')
  })
  it("ne parle pas de retard pour un suivi d'aujourd'hui", () => {
    const m = messageRecontact(suivi({ date_suivi_suggeree: '2026-10-19' }), MAINTENANT)
    expect(m).toContain("c'est aujourd'hui")
    expect(m).not.toContain('retard')
  })
})

describe('messageSage', () => {
  it('rappelle la sage initiale sans donner le numéro de la patiente', () => {
    const m = messageSage(suivi({ date_suivi_suggeree: '2026-10-12', identifiant_consultation: 'CONSEIL-1' }), { id: 'sf1', nom: "N'guessan" }, MAINTENANT)
    expect(m).toContain('ta patiente (CONSEIL-1')
    expect(m).toContain('on a 7 jours de retard')
    expect(m).not.toContain('0707070707')
  })
  it("explique à une autre sage qu'elle reprend le suivi", () => {
    const m = messageSage(suivi({ date_suivi_suggeree: '2026-10-19' }), { id: 'sf2', nom: 'Yao' }, MAINTENANT)
    expect(m).toContain("la sage N'guessan avait demandé un suivi pour sa patiente")
    expect(m).toContain('Tu peux la reprendre')
  })
})

describe('lienWhatsapp', () => {
  it('met le numéro au format international', () => {
    expect(lienWhatsapp('0707070707', 'Coucou')).toBe('https://wa.me/2250707070707?text=Coucou')
    expect(lienWhatsapp('+33612345678', 'a b')).toBe('https://wa.me/33612345678?text=a%20b')
  })
})
