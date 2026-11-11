import webpush from 'web-push'
import { supabaseAdmin } from './supabaseAdmin'

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY
const vapidSubject = process.env.VAPID_SUBJECT
const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject)

if (vapidConfigured) {
  webpush.setVapidDetails(vapidSubject!, vapidPublicKey!, vapidPrivateKey!)
}

export interface PushPayload {
  title: string
  body: string
  url: string
  // Boutons sous la notification (Android ; l'iPhone n'affiche que la notification, dont le
  // clic ouvre `url`). Chaque bouton ouvre sa propre page — voir src/sw.ts.
  actions?: { action: string; title: string; url: string }[]
}

interface SubscriptionRow {
  id: string
  endpoint: string
  p256dh: string
  auth_key: string
}

// Jamais d'exception propagée : ces envois sont toujours fire-and-forget, une notification
// ratée ne doit jamais faire échouer le flux principal (création de demande, dispatch...).
async function sendToSubscriptions(subs: SubscriptionRow[], payload: PushPayload): Promise<void> {
  if (!vapidConfigured) {
    console.error('[pushNotifications] VAPID non configuré — notification ignorée')
    return
  }
  if (subs.length === 0) return

  const payloadStr = JSON.stringify(payload)
  const expiredIds: string[] = []

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
          payloadStr,
        )
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode
        // 404/410 = abonnement expiré ou révoqué côté navigateur — nettoyage définitif.
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id)
        } else {
          console.error('[pushNotifications] échec envoi', err)
        }
      }
    }),
  )

  if (expiredIds.length > 0) {
    await supabaseAdmin.from('push_subscriptions').delete().in('id', expiredIds)
  }
}

export async function sendPushToRoles(
  roles: Array<'sage_femme' | 'coordinatrice' | 'admin'>,
  payload: PushPayload,
): Promise<void> {
  try {
    const { data: users, error: usersError } = await supabaseAdmin.from('users').select('id').in('role', roles)
    if (usersError || !users || users.length === 0) return

    const { data: subs, error: subsError } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth_key')
      .in('user_id', users.map((u) => u.id))
    if (subsError || !subs) return

    await sendToSubscriptions(subs, payload)
  } catch (err) {
    console.error('[pushNotifications] sendPushToRoles a échoué', err)
  }
}

// URL différente selon le rôle : ni la coordinatrice ni l'admin n'ont de page de détail
// par demande — juste une page de liste (/coordination/file-attente, /admin/file-attente)
// qui lit ?demande= pour scroller jusqu'à la carte et la surligner.
export async function notifyCcEtAdmin(demandeId: string, title: string, body: string): Promise<void> {
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body, url: `/coordination/file-attente?demande=${demandeId}` }),
    sendPushToRoles(['admin'], { title, body, url: `/admin/file-attente?demande=${demandeId}` }),
  ])
}

export async function notifyNouvelleDemande(demandeId: string, urgence: boolean): Promise<void> {
  const body = urgence
    ? "Une patiente a besoin d'une prise en charge prioritaire."
    : 'Une nouvelle demande vient d\'arriver.'
  const title = urgence ? '🚨 Urgence : consultation demandée' : '🚨 Consultation demandée'
  await notifyCcEtAdmin(demandeId, title, body)
}

// Urgence signalée par le bot (Sophietall, 2026-11-02) : plus de demande créée dans la file,
// seulement une alerte qui ouvre la conversation (logo alarme dessus).
export async function notifyUrgenceSignalee(tel: string, motif: string): Promise<void> {
  const title = '🚨 Urgence signalée par le bot'
  const body = motif.trim() || "Une patiente a décrit une situation urgente. Le bot l'a orientée vers les urgences."
  const q = `?tel=${encodeURIComponent(tel)}`
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body, url: `/coordination/whatsapp${q}` }),
    sendPushToRoles(['admin'], { title, body, url: `/admin/whatsapp${q}` }),
  ])
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  try {
    const { data: subs, error } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth_key')
      .eq('user_id', userId)
    if (error || !subs) return

    await sendToSubscriptions(subs, payload)
  } catch (err) {
    console.error('[pushNotifications] sendPushToUser a échoué', err)
  }
}
