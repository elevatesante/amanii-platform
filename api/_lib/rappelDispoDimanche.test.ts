import { describe, it, expect, vi, beforeEach } from 'vitest'

const etat = vi.hoisted(() => ({
  config: new Map<string, string>(),
  sfs: [] as { id: string; nom: string }[],
  dispos: [] as { sf_id: string; date: string; creneau: string }[],
  filtresDispos: [] as [string, string][],
}))

vi.mock('./supabaseAdmin', () => {
  function requete(table: string) {
    const filtres: [string, string][] = []
    const q = {
      select: () => q,
      eq: (col: string, val: unknown) => { if (table === 'config') filtres.push([col, String(val)]); return q },
      gte: (col: string, val: string) => { etat.filtresDispos.push([`>=${col}`, val]); return q },
      lte: (col: string, val: string) => { etat.filtresDispos.push([`<=${col}`, val]); return q },
      maybeSingle: async () => {
        const v = etat.config.get(filtres[0][1])
        return { data: v ? { valeur: v } : null, error: null }
      },
      insert: async (ligne: { cle: string; valeur: string }) => {
        if (etat.config.has(ligne.cle)) return { error: { code: '23505' } }
        etat.config.set(ligne.cle, ligne.valeur)
        return { error: null }
      },
      upsert: async (ligne: { cle: string; valeur: string }) => { etat.config.set(ligne.cle, ligne.valeur); return { error: null } },
      delete: () => ({ eq: async (_c: string, cle: string) => { etat.config.delete(cle); return { error: null } } }),
      then: (ok: (r: unknown) => void) =>
        ok({ data: table === 'users' ? etat.sfs : etat.dispos, error: null }),
    }
    return q
  }
  return { supabaseAdmin: { from: requete } }
})

const push = vi.hoisted(() => ({ user: vi.fn(async () => {}), roles: vi.fn(async () => {}) }))
vi.mock('./pushNotifications', () => ({ sendPushToUser: push.user, sendPushToRoles: push.roles }))

import { envoyerRappelDispoDimanche, resumerCreneaux, resumerJournee } from './rappelDispoDimanche'

const DIMANCHE_19H30 = new Date('2026-10-25T19:30:00Z')

beforeEach(() => {
  etat.config.clear()
  etat.filtresDispos = []
  etat.sfs = [{ id: 'a', nom: 'Kouadio' }, { id: 'b', nom: "N'guessan" }, { id: 'c', nom: 'Yao' }]
  etat.dispos = [{ sf_id: 'b', date: '2026-10-29', creneau: 'soir' }, { sf_id: 'b', date: '2026-10-26', creneau: 'apres_midi' }, { sf_id: 'b', date: '2026-10-26', creneau: 'matin' }]
  push.user.mockClear()
  push.roles.mockClear()
})

describe('envoyerRappelDispoDimanche', () => {
  it('écrit à toutes les sages et donne aux coordinatrices les noms de celles sans dispo', async () => {
    await envoyerRappelDispoDimanche(DIMANCHE_19H30)
    const envois = push.user.mock.calls.map((c) => [(c as unknown[])[0], ((c as unknown[])[1] as { body: string }).body])
    expect(envois.map(([id]) => id)).toEqual(['a', 'b', 'c'])
    expect(envois[0][1]).toContain('encore vide')
    expect(envois[1][1]).toContain('tu as mis : lundi matin et après-midi, jeudi soir')
    expect(etat.filtresDispos).toEqual([['>=date', '2026-10-26'], ['<=date', '2026-11-01']])
    const corps = (push.roles.mock.calls[0] as unknown[])[1] as { body: string }
    expect(corps.body).toContain('2 sages-femmes sans dispo la semaine prochaine : Bamba, Yao')
  })

  it("n'envoie qu'une fois par dimanche", async () => {
    await envoyerRappelDispoDimanche(DIMANCHE_19H30)
    await envoyerRappelDispoDimanche(new Date('2026-10-25T19:35:00Z'))
    expect(push.user).toHaveBeenCalledTimes(3)
  })

  it('met les boutons « Je confirme » / « Je modifie » quand la semaine est remplie', async () => {
    await envoyerRappelDispoDimanche(DIMANCHE_19H30)
    const remplie = (push.user.mock.calls[1] as unknown[])[1] as { body: string; actions?: { title: string; url: string }[] }
    expect(remplie.body).toBe('Coucou ma sage 💜 Pour la semaine qui arrive, tu as mis : lundi matin et après-midi, jeudi soir. Tu confirmes ?')
    expect(remplie.actions?.map((a) => a.title)).toEqual(['Je confirme', 'Je modifie'])
    const vide = (push.user.mock.calls[0] as unknown[])[1] as { url: string; actions?: unknown }
    expect(vide.url).toBe('/sf/profil?semaine=1')
    expect(vide.actions).toBeUndefined()
  })

  it('résume les créneaux jour par jour', () => {
    expect(resumerCreneaux([{ date: '2026-10-27', creneau: 'soir' }])).toBe('mardi soir')
    expect(resumerJournee(['soir', 'apres_midi', 'matin'])).toBe("le matin, l'après-midi et le soir")
  })

  it("ne fait rien en dehors du dimanche 19h-20h", async () => {
    await envoyerRappelDispoDimanche(new Date('2026-10-25T18:59:00Z'))
    await envoyerRappelDispoDimanche(new Date('2026-10-26T19:30:00Z'))
    expect(push.user).not.toHaveBeenCalled()
  })
})
