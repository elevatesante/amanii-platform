import crypto from 'node:crypto'

// Client Wave Checkout (Wave for Business, Côte d'Ivoire — XOF) — sur le même principe
// que api/_lib/whatsapp.ts pour Twilio : un helper d'envoi + une vérification de webhook.
//
// Endpoint, champs et format de signature vérifiés le 2026-08-11 contre la documentation
// publique https://docs.wave.com/checkout et https://docs.wave.com/webhook (accessible
// sans compte Wave Business — seules les vraies clés API/secret webhook restent à obtenir
// une fois le compte créé côté Sophie).

const WAVE_API_BASE_URL = 'https://api.wave.com/v1'

function getApiKey(): string {
  const key = process.env.WAVE_API_KEY
  if (!key) throw new Error('WAVE_API_KEY manquant')
  return key
}

export interface CreateCheckoutSessionParams {
  amount: number // FCFA (XOF, pas de décimales)
  service: 'conseil' | 'ecoute' | 'echange'
  tel: string // @sensitive — utilisé uniquement comme référence, jamais loggé en clair
  paiementId: string // id de la ligne paiements_patientes, transmis en client_reference pour le webhook
}

export interface CheckoutSession {
  id: string
  waveLaunchUrl: string
}

export async function createCheckoutSession(params: CreateCheckoutSessionParams): Promise<CheckoutSession> {
  const successUrl = process.env.WAVE_SUCCESS_URL
  const errorUrl = process.env.WAVE_ERROR_URL
  if (!successUrl || !errorUrl) throw new Error('WAVE_SUCCESS_URL / WAVE_ERROR_URL manquants')

  const res = await fetch(`${WAVE_API_BASE_URL}/checkout/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: String(params.amount),
      currency: 'XOF',
      client_reference: params.paiementId,
      success_url: successUrl,
      error_url: errorUrl,
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Wave checkout session échouée (${res.status}): ${body}`)
  }

  const data = (await res.json()) as { id: string; wave_launch_url: string }
  if (!data.id || !data.wave_launch_url) {
    throw new Error('Réponse Wave inattendue (id ou wave_launch_url manquant)')
  }
  return { id: data.id, waveLaunchUrl: data.wave_launch_url }
}

// Fenêtre de tolérance pour rejeter un webhook rejoué (replay attack), en secondes —
// recommandation Wave.
const WEBHOOK_MAX_AGE_S = 5 * 60

// Vérifie la signature du webhook Wave. Format réel de l'en-tête "Wave-Signature" :
// "t=<timestamp unix>,v1=<HMAC-SHA256 hex>" — le HMAC porte sur la concaténation
// "<timestamp><corps brut>" (pas le corps seul), avec WAVE_WEBHOOK_SECRET comme clé.
export function verifyWaveWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = process.env.WAVE_WEBHOOK_SECRET
  if (!secret || !signatureHeader) return false

  const parts = Object.fromEntries(
    signatureHeader.split(',').map(p => p.split('=') as [string, string]),
  )
  const timestamp = parts.t
  const receivedSignature = parts.v1
  if (!timestamp || !receivedSignature) return false

  const ageS = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!Number.isFinite(ageS) || ageS > WEBHOOK_MAX_AGE_S) return false

  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}${rawBody}`).digest('hex')

  // Comparaison à temps constant pour éviter une attaque par timing.
  const expectedBuf = Buffer.from(expected)
  const receivedBuf = Buffer.from(receivedSignature)
  if (expectedBuf.length !== receivedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, receivedBuf)
}
