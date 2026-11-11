import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToRoles } from './pushNotifications'

// Relevé du lundi (Sophietall, 2026-11-08, étape 3 du plan Mary/Sally/John) : chaque lundi
// à partir de 8h (Abidjan = UTC), une notification à l'admin avec les chiffres de la semaine
// passée (lundi → dimanche) comparés à la semaine d'avant, pour voir si les changements du
// bot marchent sans relire les conversations. Chiffres de stats_tunnel (migration 088),
// donc anonymes. La notification ouvre la page Tunnel. Une seule fois par semaine (clé config).

const CLE_DERNIER_RELEVE = 'releve_hebdo_dernier'
const HEURE_ENVOI_UTC = 8
const JOUR_MS = 24 * 60 * 60 * 1000

const LIBELLES_FREIN: Record<string, string> = {
  pas_argent: "pas d'argent",
  reflechir: '« je vais réfléchir »',
  refus: 'refuse la sage-femme',
  prefere_ecrire: "préfère écrire",
  gratuit: '« c’est gratuit ? »',
}

interface Stats {
  personnes: number
  etapes: Record<string, number>
  freins: { frein: string; personnes: number }[]
}

export interface ChiffresSemaine {
  personnes: number
  proposees: number
  oui: number
  payees: number
  consultations: number
  freinPrincipal: string | null
  avisNegatifs: number
}

function pourcent(n: number, sur: number): string {
  return sur > 0 ? `${Math.round((100 * n) / sur)} %` : '–'
}

// Lundi 00:00 UTC de la semaine qui contient `d`.
export function debutDeSemaine(d: Date): Date {
  const jour = (d.getUTCDay() + 6) % 7 // lundi = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - jour))
}

async function chiffres(debut: Date, fin: Date): Promise<ChiffresSemaine> {
  const { data, error } = await supabaseAdmin.rpc('stats_tunnel', {
    p_debut: debut.toISOString(),
    p_fin: fin.toISOString(),
    p_source: null,
    p_carte_jeune: null,
    p_inclure_test: false,
  })
  if (error) throw error
  const s = data as Stats
  const { count } = await supabaseAdmin
    .from('avis_signales')
    .select('id', { count: 'exact', head: true })
    .in('niveau', ['mitige', 'negatif', 'grave'])
    .gte('created_at', debut.toISOString())
    .lt('created_at', fin.toISOString())
  const frein = s.freins?.[0]
  return {
    personnes: s.personnes ?? 0,
    proposees: s.etapes?.proposition ?? 0,
    oui: s.etapes?.lien ?? 0,
    payees: s.etapes?.paiement_confirme ?? 0,
    consultations: s.etapes?.consultation ?? 0,
    freinPrincipal: frein ? `${LIBELLES_FREIN[frein.frein] ?? frein.frein} (${frein.personnes})` : null,
    avisNegatifs: count ?? 0,
  }
}

export function texteReleve(c: ChiffresSemaine, avant: ChiffresSemaine): string {
  const lignes = [
    `${c.personnes} personnes, sage-femme proposée à ${c.proposees}.`,
    `Oui : ${c.oui} (${pourcent(c.oui, c.proposees)}, avant ${pourcent(avant.oui, avant.proposees)}).`,
    `Payé : ${c.payees} (${pourcent(c.payees, c.oui)} des liens, avant ${pourcent(avant.payees, avant.oui)}). Consultations : ${c.consultations}.`,
  ]
  if (c.freinPrincipal) lignes.push(`Frein n°1 : ${c.freinPrincipal}.`)
  lignes.push(`Avis à regarder : ${c.avisNegatifs}.`)
  return lignes.join(' ')
}

export async function envoyerReleveHebdo(maintenant = new Date()): Promise<void> {
  if (maintenant.getUTCDay() !== 1 || maintenant.getUTCHours() < HEURE_ENVOI_UTC) return
  const cetteSemaine = debutDeSemaine(maintenant)
  const cle = cetteSemaine.toISOString().slice(0, 10)

  const { data: deja } = await supabaseAdmin.from('config').select('valeur').eq('cle', CLE_DERNIER_RELEVE).maybeSingle()
  if (deja?.valeur === cle) return
  // Réservé avant l'envoi : un passage concurrent du cron n'envoie pas deux fois.
  await supabaseAdmin.from('config').upsert({ cle: CLE_DERNIER_RELEVE, valeur: cle })

  try {
    const semaine = await chiffres(new Date(cetteSemaine.getTime() - 7 * JOUR_MS), cetteSemaine)
    const avant = await chiffres(new Date(cetteSemaine.getTime() - 14 * JOUR_MS), new Date(cetteSemaine.getTime() - 7 * JOUR_MS))
    await sendPushToRoles(['admin'], {
      title: '📊 Relevé de la semaine',
      body: texteReleve(semaine, avant),
      url: '/admin/tunnel',
    })
  } catch (error) {
    console.error('[releveHebdo] échec du relevé', error)
  }
}
