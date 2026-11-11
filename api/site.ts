import type { VercelRequest, VercelResponse } from '@vercel/node'
import webpush from 'web-push'
import { supabaseAdmin } from './_lib/supabaseAdmin'

// Tout ce qui concerne le site vitrine amanii.chat (projet amanii-site, migration 074) dans UNE
// seule fonction serverless : l'offre Hobby de Vercel plafonne le projet à 12 fonctions.
//   GET  /api/site?action=config    → clé publique VAPID (le site abonne avec les mêmes clés que l'appli)
//   POST /api/site?action=contact   → formulaire « Restons en contact » → messages_site
//   POST /api/site?action=abonner   → abonnement push anonyme → abonnements_push_site
//   POST /api/site?action=diffuser  → (admin) notification à toutes les abonnées, historisée dans notifications_site
// config/contact/abonner sont publics et appelés depuis un autre domaine (pas de cookie ni de
// session) : CORS ouvert sans risque. diffuser exige un jeton admin.

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
const vapidSubject = process.env.VAPID_SUBJECT

const texte = (v: unknown) => (typeof v === 'string' ? v : null)

// Les RPC lèvent des codes en MAJUSCULES (NOM_INVALIDE…) : renvoyés tels quels au site.
function repondreErreurRpc(res: VercelResponse, contexte: string, error: { message: string }) {
  const code = /^[A-Z_]+$/.test(error.message) ? error.message : 'ERREUR'
  if (code === 'ERREUR') console.error(`[site/${contexte}]`, error)
  res.status(code === 'ERREUR' ? 500 : 400).json({ error: code })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action ?? '')

  if (action !== 'diffuser') {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Max-Age', '86400')
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
  }

  if (action === 'config' && req.method === 'GET') {
    if (!vapidPublicKey) {
      res.status(500).json({ error: 'Notifications non configurées' })
      return
    }
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.status(200).json({ vapidPublicKey })
    return
  }

  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }
  const corps = (req.body ?? {}) as Record<string, unknown>

  if (action === 'contact') {
    const { error } = await supabaseAdmin.rpc('envoyer_message_site', {
      p_nom: texte(corps.nom),
      p_telephone: texte(corps.telephone),
      p_email: texte(corps.email),
      p_message: texte(corps.message),
      p_consentement: corps.consentement === true,
      p_piege: texte(corps.piege),
    })
    if (error) return repondreErreurRpc(res, 'contact', error)
    res.status(200).json({ ok: true })
    return
  }

  if (action === 'abonner') {
    const { error } = await supabaseAdmin.rpc('abonner_notifications_site', {
      p_endpoint: texte(corps.endpoint),
      p_p256dh: texte(corps.p256dh),
      p_auth: texte(corps.auth),
      p_plateforme: texte(corps.plateforme),
    })
    if (error) return repondreErreurRpc(res, 'abonner', error)
    res.status(200).json({ ok: true })
    return
  }

  if (action === 'diffuser') {
    await diffuser(req, res)
    return
  }

  res.status(404).json({ error: 'Action inconnue' })
}

async function diffuser(req: VercelRequest, res: VercelResponse) {

  const authHeader = req.headers.authorization
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) {
    res.status(401).json({ error: 'Non authentifié' })
    return
  }

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token)
  if (userError || !userData.user) {
    res.status(401).json({ error: 'Session invalide' })
    return
  }

  const { data: profil } = await supabaseAdmin.from('users').select('role').eq('id', userData.user.id).maybeSingle()
  if (profil?.role !== 'admin') {
    res.status(403).json({ error: 'Accès refusé' })
    return
  }

  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    res.status(500).json({ error: 'Notifications non configurées (VAPID)' })
    return
  }
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

  const { titre, corps, url } = (req.body ?? {}) as { titre?: string; corps?: string; url?: string }
  const titrePropre = titre?.trim() ?? ''
  const corpsPropre = corps?.trim() ?? ''
  // Lien interne au site uniquement (/temoignages/…) ou lien https complet.
  const urlPropre = url?.trim() || '/'
  if (!titrePropre || titrePropre.length > 80 || !corpsPropre || corpsPropre.length > 300) {
    res.status(400).json({ error: 'Titre (80 caractères max) et message (300 max) requis' })
    return
  }
  if (!/^(\/|https:\/\/)/.test(urlPropre)) {
    res.status(400).json({ error: 'Le lien doit commencer par / ou https://' })
    return
  }

  const { data: abonnements, error: abonnementsError } = await supabaseAdmin
    .from('abonnements_push_site')
    .select('id, endpoint, p256dh, auth_key')
  if (abonnementsError) {
    res.status(500).json({ error: 'Lecture des abonnées impossible' })
    return
  }

  const charge = JSON.stringify({ title: titrePropre, body: corpsPropre, url: urlPropre })
  const expires: string[] = []
  let recues = 0

  // Par paquets de 50 pour ne pas ouvrir des centaines de connexions d'un coup.
  const liste = abonnements ?? []
  for (let i = 0; i < liste.length; i += 50) {
    await Promise.all(
      liste.slice(i, i + 50).map(async (abonnement) => {
        try {
          await webpush.sendNotification(
            { endpoint: abonnement.endpoint, keys: { p256dh: abonnement.p256dh, auth: abonnement.auth_key } },
            charge,
            { TTL: 24 * 3600 },
          )
          recues++
        } catch (err) {
          const statusCode = (err as { statusCode?: number }).statusCode
          // 404/410 = abonnement révoqué (appli supprimée, notifications coupées) : nettoyage.
          if (statusCode === 404 || statusCode === 410) expires.push(abonnement.id)
          else console.error('[diffuser-site] échec envoi', statusCode, err)
        }
      }),
    )
  }

  if (expires.length > 0) {
    await supabaseAdmin.from('abonnements_push_site').delete().in('id', expires)
  }

  await supabaseAdmin.from('notifications_site').insert({
    titre: titrePropre,
    corps: corpsPropre,
    url: urlPropre,
    envoye_par: userData.user.id,
    nb_destinataires: liste.length,
    nb_recues: recues,
    nb_expirees: expires.length,
  })

  res.status(200).json({ destinataires: liste.length, recues, expirees: expires.length })
}
