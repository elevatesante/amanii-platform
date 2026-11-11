import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToRoles } from './pushNotifications'

// Modèles WhatsApp soumis à Meta le 2026-09-24 via l'API Content de Twilio (catégorie
// UTILITY, langue fr) — un par message envoyé à l'initiative d'Amanii (voir
// sendWhatsappMessage dans whatsapp.ts). La validation Meta prend de quelques heures à
// 48 h : le cron vérifie chaque heure leur statut et n'active un modèle (config
// `whatsapp_modele_<cle>`) qu'une fois approuvé. Un modèle refusé déclenche une
// notification à l'admin ; le message libre continue d'être utilisé en attendant.
export const MODELES_WHATSAPP: Record<string, string> = {
  satisfaction: 'HX723d0e51ed8a57a1dd20f19c680e2d17',
  verif_sf_contactee: 'HXff0691ed6e2cd01a3b6b3e7c7e058f5f',
  sf_confirmee: 'HX84289a4e300196448b0bc905e33b00d2',
  patiente_injoignable: 'HX2ce314b26261b2e012b87222e2418d4f',
  suivi_recommande: 'HXde56a622b30fbeb513f684840b816d30',
  rappel_structures: 'HXa6b6018da23b9a243888e6540ce7722f',
  suivi_sf_confirmee: 'HXd7126e40d5765dcb15c1a595094b4b13',
  paiement_recu: 'HX50098445e1783be572b4ffa74785dfe3',
  paiement_introuvable: 'HX4537302c8273725dd2ba6ad853d16df8',
  rappel_suivi: 'HX9d3d418e5c812341e08a0d61c861d1e2',
  cycle_fertilite: 'HXa86fba2ada26c5668467c1e95b356b85',
  cycle_j_moins_3: 'HXe624801537013208de7e44d2a3966196',
  cycle_jour_j: 'HX72d6923dfbb3e93f0324cc5849b29687',
  cycle_pendant_regles: 'HX7d611389b8db34c265a1fea5757fd101',
  cycle_fin_regles: 'HX9223329b0e7976c4d65a789851a5e6bf',
  cycle_fin_j7: 'HXb81f15145c1eb311e632948fddc29de1',
  cycle_pause: 'HX207075e46c8df2943e5093371c619fba',
  paiement_cycle_recu: 'HX97fe263346f31f923e85d25a301f56a1',
}

interface ApprobationTwilio {
  whatsapp?: { status?: string; rejection_reason?: string }
}

export async function verifierModelesApprouves(): Promise<void> {
  // Une fois par heure suffit (le cron tourne toutes les 5 minutes).
  if (new Date().getUTCMinutes() >= 5) return
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) return

  try {
    const { data: deja } = await supabaseAdmin.from('config').select('cle, valeur').like('cle', 'whatsapp_modele_%')
    const traites = new Set((deja ?? []).map((r) => r.cle as string))
    const auth = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`
    // Modèles créés automatiquement (creerModelesManquants) : SID gardé en config.
    const crees = Object.fromEntries((deja ?? [])
      .filter((r) => (r.cle as string).startsWith(PREFIXE_SID))
      .map((r) => [(r.cle as string).slice(PREFIXE_SID.length), r.valeur as string]))

    for (const [cle, sid] of Object.entries({ ...MODELES_WHATSAPP, ...crees })) {
      if (traites.has(`whatsapp_modele_${cle}`) || traites.has(`whatsapp_modele_refuse_${cle}`)) continue
      const res = await fetch(`https://content.twilio.com/v1/Content/${sid}/ApprovalRequests`, { headers: { Authorization: auth } })
      if (!res.ok) continue
      const statut = ((await res.json()) as ApprobationTwilio).whatsapp
      if (statut?.status === 'approved') {
        await supabaseAdmin.from('config').insert({ cle: `whatsapp_modele_${cle}`, valeur: sid })
      } else if (statut?.status === 'rejected') {
        await supabaseAdmin.from('config').insert({ cle: `whatsapp_modele_refuse_${cle}`, valeur: statut.rejection_reason ?? 'refusé' })
        await sendPushToRoles(['admin'], {
          title: 'Modèle WhatsApp refusé par Meta',
          body: `Le modèle « ${cle} » a été refusé (${statut.rejection_reason ?? 'sans motif'}). Le message libre reste utilisé en attendant.`,
          url: '/admin/dashboard',
        })
      }
    }
  } catch (err) {
    console.error('[whatsappModeles] vérification des modèles impossible', err)
  }
}

// ─── Modèles créés automatiquement (Sophietall, 2026-11-02) ────────────────────────────────
// Suivi par écrit et retour après orientation (retoursPatientes.ts) : messages envoyés une
// semaine ou plus après le dernier message de la patiente, donc interdits sans modèle validé.
// Le cron les crée une fois via l'API Content de Twilio et les soumet à Meta (UTILITY, fr) ;
// verifierModelesApprouves les active ensuite comme les autres. Meta refuse une variable au
// tout début ou à la toute fin du texte : elle est toujours au milieu.
const PREFIXE_SID = 'whatsapp_modele_sid_'

const MODELES_A_CREER: Record<string, { corps: string; exemple?: string; boutons?: string[] }> = {
  satisfaction_v2: {
    corps: "Comment ça s'est passé avec la sage-femme ? 😊",
  },
  suivi_nouvelles: {
    corps: "Coucou 💜 C'est Amanii. Comme convenu après ton échange avec la sage-femme, on prend de tes nouvelles : comment tu vas depuis ? Dis-moi en quelques mots.",
  },
  // Accord pour le suivi avec boutons (Sophietall, 2026-11-02 : « un bouton oui/non pour
  // prendre l'accord de la patiente, ça serait comme un engagement de sa part » ; redemandé le
  // 2026-11-08). Le texte du bouton touché arrive comme un message (« Oui » / « Non »), lu
  // par retoursPatientes.enregistrerRetourPatiente.
  accord_suivi: {
    corps: "Coucou 💜 C'est Amanii. La sage-femme aimerait prendre de tes nouvelles {{1}}. Tu es d'accord pour qu'on revienne vers toi à ce moment-là ?",
    exemple: 'autour du 12 novembre',
    boutons: ['Oui', 'Non'],
  },
  suivi_orientation: {
    corps: "Coucou 💜 C'est Amanii. La sage-femme t'avait conseillé ce lieu : {{1}}. Est-ce que tu as pu y aller ? Réponds OUI ou NON 😊",
    exemple: 'SSSU-SAJ Koumassi 1, Koumassi',
  },
}

export async function creerModelesManquants(): Promise<void> {
  if (new Date().getUTCMinutes() >= 5) return // une fois par heure suffit
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) return
  const auth = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`

  try {
    const { data: deja } = await supabaseAdmin.from('config').select('cle').like('cle', `${PREFIXE_SID}%`)
    const existants = new Set((deja ?? []).map((r) => (r.cle as string).slice(PREFIXE_SID.length)))

    for (const [cle, { corps, exemple, boutons }] of Object.entries(MODELES_A_CREER)) {
      if (existants.has(cle) || MODELES_WHATSAPP[cle]) continue
      const res = await fetch('https://content.twilio.com/v1/Content', {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          friendly_name: `amanii_${cle}`,
          language: 'fr',
          ...(exemple ? { variables: { 1: exemple } } : {}),
          types: boutons
            ? {
                'twilio/quick-reply': { body: corps, actions: boutons.map(titre => ({ title: titre, id: titre.toLowerCase() })) },
                'twilio/text': { body: corps },
              }
            : { 'twilio/text': { body: corps } },
        }),
      })
      if (!res.ok) {
        console.error('[whatsappModeles] création du modèle refusée', cle, res.status, await res.text())
        continue
      }
      const { sid } = (await res.json()) as { sid: string }
      await supabaseAdmin.from('config').insert({ cle: `${PREFIXE_SID}${cle}`, valeur: sid })

      const approbation = await fetch(`https://content.twilio.com/v1/Content/${sid}/ApprovalRequests/whatsapp`, {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `amanii_${cle}`, category: 'UTILITY' }),
      })
      if (!approbation.ok) console.error('[whatsappModeles] soumission à Meta refusée', cle, approbation.status, await approbation.text())
      else console.log('[whatsappModeles] modèle créé et soumis à Meta', { cle, sid })
    }
  } catch (err) {
    console.error('[whatsappModeles] création des modèles impossible', err)
  }
}
