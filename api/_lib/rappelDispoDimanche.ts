import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToRoles, sendPushToUser } from './pushNotifications'

const HEURE_RAPPEL = 19 // Abidjan = UTC+0

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const CRENEAUX: Record<string, string> = { matin: 'matin', apres_midi: 'après-midi', soir: 'soir' }
const ORDRE_CRENEAU: Record<string, number> = { matin: 0, apres_midi: 1, soir: 2 }

// « lundi matin et après-midi, jeudi soir »
export function resumerCreneaux(dispos: { date: string; creneau: string }[]): string {
  const parJour = new Map<string, string[]>()
  for (const d of [...dispos].sort((a, b) => a.date.localeCompare(b.date) || ORDRE_CRENEAU[a.creneau] - ORDRE_CRENEAU[b.creneau])) {
    parJour.set(d.date, [...(parJour.get(d.date) ?? []), CRENEAUX[d.creneau] ?? d.creneau])
  }
  return [...parJour].map(([date, c]) => `${JOURS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${c.join(' et ')}`).join(', ')
}

const LIBELLE_JOURNEE: Record<string, string> = { matin: 'le matin', apres_midi: "l'après-midi", soir: 'le soir' }

// « le matin et le soir », « le matin, l'après-midi et le soir »
export function resumerJournee(creneaux: string[]): string {
  const l = [...new Set(creneaux)].sort((a, b) => ORDRE_CRENEAU[a] - ORDRE_CRENEAU[b]).map((c) => LIBELLE_JOURNEE[c] ?? c)
  return l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`
}

// Rappel du dimanche soir (Sophietall, 2026-10-19) : les sages-femmes ne tiennent pas leurs
// disponibilités à jour. Le dimanche entre 19h et 20h, chaque sage-femme active reçoit une
// notification (jamais de WhatsApp aux sages — Sophietall) : semaine vide → « mets tes
// créneaux » ; semaine remplie → « tu confirmes tes créneaux ? » avec la liste et les boutons
// « Je confirme » / « Je modifie » (« même si c'est rempli on lui demande si elle confirme »).
// Les coordinatrices reçoivent les noms de celles qui n'ont rien mis. Dédupliqué par
// semaine via la table config (une clé par dimanche).
export async function envoyerRappelDispoDimanche(maintenant = new Date()): Promise<void> {
  if (maintenant.getUTCDay() !== 0) return
  const heure = maintenant.getUTCHours()
  if (heure < HEURE_RAPPEL || heure >= HEURE_RAPPEL + 1) return

  const dimanche = maintenant.toISOString().slice(0, 10)
  const cle = `rappel_dispo_dimanche_${dimanche}`
  const { data: deja } = await supabaseAdmin.from('config').select('valeur').eq('cle', cle).maybeSingle()
  if (deja) return
  const { error: errVerrou } = await supabaseAdmin.from('config').insert({ cle, valeur: `en cours ${maintenant.toISOString()}` })
  if (errVerrou) return // un autre passage du cron l'a pris

  const lundi = new Date(maintenant.getTime() + 86_400_000).toISOString().slice(0, 10)
  const dimancheSuivant = new Date(maintenant.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)

  try {
    const [{ data: sfs, error: errSfs }, { data: dispos, error: errDispos }] = await Promise.all([
      supabaseAdmin.from('users').select('id, nom').eq('role', 'sage_femme').eq('actif', true).eq('indisponible', false),
      supabaseAdmin.from('disponibilites').select('sf_id, date, creneau').gte('date', lundi).lte('date', dimancheSuivant),
    ])
    if (errSfs || errDispos) throw errSfs ?? errDispos

    const parSf = new Map<string, { date: string; creneau: string }[]>()
    for (const d of (dispos ?? []) as { sf_id: string; date: string; creneau: string }[]) {
      parSf.set(d.sf_id, [...(parSf.get(d.sf_id) ?? []), d])
    }
    const actives = (sfs ?? []) as { id: string; nom: string | null }[]
    const sansDispo = actives.filter((sf) => !parSf.has(sf.id))

    await Promise.all(
      actives.map((sf) => {
        const siennes = parSf.get(sf.id)
        return sendPushToUser(sf.id, siennes
          ? {
              title: 'Tes dispos de la semaine',
              body: `Coucou ma sage 💜 Pour la semaine qui arrive, tu as mis : ${resumerCreneaux(siennes)}. Tu confirmes ?`,
              url: '/sf/profil?confirmer=semaine',
              actions: [
                { action: 'oui', title: 'Je confirme', url: '/sf/profil?confirmer=semaine&reponse=oui' },
                { action: 'modifier', title: 'Je modifie', url: '/sf/profil?semaine=1' },
              ],
            }
          : {
              title: 'Tes dispos de la semaine',
              body: "Coucou ma sage 💜 Ta semaine qui arrive est encore vide. Tu peux mettre tes créneaux ? Ça prend 1 minute et les patientes comptent sur toi.",
              url: '/sf/profil?semaine=1',
            })
      }),
    )

    if (sansDispo.length > 0) {
      const noms = sansDispo.map((sf) => sf.nom ?? '—').join(', ')
      const body = `${sansDispo.length} sage${sansDispo.length > 1 ? 's' : ''}-femme${sansDispo.length > 1 ? 's' : ''} sans dispo la semaine prochaine : ${noms}. Elles ont reçu un rappel.`
      await Promise.all([
        sendPushToRoles(['coordinatrice'], { title: 'Dispos de la semaine', body, url: '/coordination/disponibilites' }),
        sendPushToRoles(['admin'], { title: 'Dispos de la semaine', body, url: '/admin/disponibilites' }),
      ])
    }

    await supabaseAdmin.from('config').upsert({ cle, valeur: `fait : ${sansDispo.length} sans dispo` })
  } catch (err) {
    console.error('[rappelDispoDimanche] échec', err)
    await supabaseAdmin.from('config').delete().eq('cle', cle) // réessaie au passage suivant
  }
}
