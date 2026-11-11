import type { Page } from '@playwright/test'

// Supabase-js construit la clé avec : sb-${hostname.split('.')[0]}-auth-token
// Pour https://supabase.amanii.chat → sb-supabase-auth-token
const STORAGE_KEY = 'sb-supabase-auth-token'
const BASE_URL = 'https://supabase.amanii.chat'

/** Encode en Base64url (compatible JWT) */
function b64url(str: string): string {
  return Buffer.from(str).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

/** Crée un JWT valide (non-signé mais parseable par supabase-js) */
function makeJwt(payload: Record<string, unknown>): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(payload))
  return `${header}.${body}.fake_sig`
}

function makeFakeSession(role: 'sage_femme' | 'coordinatrice' | 'admin', userId: string) {
  const iat = Math.floor(Date.now() / 1000)
  // expires_at très lointain pour ne pas déclencher de refresh
  const exp = iat + 3600 * 24 * 365

  const jwtPayload = {
    sub: userId,
    aud: 'authenticated',
    role: 'authenticated',
    iat,
    exp,
    email: `${role}@amanii.test`,
    user_metadata: { role, prenom: rolePrenoms[role], nom: 'Test' },
    app_metadata: { role },
  }

  const accessToken = makeJwt(jwtPayload)
  const user = {
    id: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: `${role}@amanii.test`,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    user_metadata: { role, prenom: rolePrenoms[role], nom: 'Test' },
    app_metadata: { role },
  }

  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600 * 24 * 365,
    expires_at: exp,
    refresh_token: 'fake-refresh-' + role,
    user,
  }
}

const rolePrenoms = {
  sage_femme: 'Aminata',
  coordinatrice: 'Sophie',
  admin: 'Directrice',
}

const roleIds = {
  sage_femme: '11111111-1111-1111-1111-111111111111',
  coordinatrice: '22222222-2222-2222-2222-222222222222',
  admin: '33333333-3333-3333-3333-333333333333',
}

/** Injecte une fausse session Supabase dans le localStorage */
export async function mockAuth(page: Page, role: 'sage_femme' | 'coordinatrice' | 'admin') {
  const session = makeFakeSession(role, roleIds[role])

  // Mettre en place le localStorage avant le chargement de la page
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, JSON.stringify(value))
    },
    { key: STORAGE_KEY, value: session },
  )
}

/** Intercepte toutes les requêtes Supabase REST et auth pour renvoyer des réponses vides ou minimales */
export async function mockSupabaseApiEmpty(page: Page, role: 'sage_femme' | 'coordinatrice' | 'admin') {
  const userId = roleIds[role]
  const session = makeFakeSession(role, userId)

  // Auth: getSession → renvoie la session
  await page.route(`${BASE_URL}/auth/v1/user*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session.user),
    })
  })

  // Auth: refresh token
  await page.route(`${BASE_URL}/auth/v1/token*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session),
    })
  })

  // REST API: tous les endpoints → tableau vide par défaut
  await page.route(`${BASE_URL}/rest/v1/**`, async (route) => {
    const url = route.request().url()

    // users → renvoie le profil de l'utilisateur courant
    if (url.includes('/users')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: userId, prenom: rolePrenoms[role], nom: 'Test', role }]),
      })
      return
    }

    // Réponse vide par défaut
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })

  // Realtime websocket → ignorer
  await page.route(`${BASE_URL}/realtime/**`, async (route) => {
    await route.abort()
  })
}

/** Prépare une session SF complète avec des données de test */
export async function mockSupabaseSfWithData(page: Page) {
  const role = 'sage_femme' as const
  const userId = roleIds[role]
  const session = makeFakeSession(role, userId)

  await page.route(`${BASE_URL}/auth/v1/user*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session.user),
    })
  })

  await page.route(`${BASE_URL}/auth/v1/token*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session),
    })
  })

  await page.route(`${BASE_URL}/rest/v1/**`, async (route) => {
    const url = route.request().url()

    if (url.includes('/users')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: userId, prenom: 'Aminata', nom: 'Koné', role }]),
      })
      return
    }

    // teleconseils → une carte en attente_sf (avec boutons Accepter/Refuser)
    if (url.includes('/teleconseils')) {
      const heurExpiration = new Date(Date.now() + 15 * 60 * 1000).toISOString()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'tc-001',
            statut: 'en_attente_sf',
            heure_dispatch: new Date().toISOString(),
            heure_expiration: heurExpiration,
            action_sf: null,
            message_patiente: null,
            sf_id: userId,
            demandes: { identifiant_unique: 'C-0001', tel: '+2250700000000' },
            rapports_conseil: { service: 'Maternité', motifs: ['Allaitement'] },
          },
        ]),
      })
      return
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })

  await page.route(`${BASE_URL}/realtime/**`, async (route) => {
    await route.abort()
  })
}

/** Prépare une session CC avec des données de test */
export async function mockSupabaseCoordWithData(page: Page) {
  const role = 'coordinatrice' as const
  const userId = roleIds[role]
  const session = makeFakeSession(role, userId)

  await page.route(`${BASE_URL}/auth/v1/user*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session.user),
    })
  })

  await page.route(`${BASE_URL}/auth/v1/token*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(session),
    })
  })

  await page.route(`${BASE_URL}/rest/v1/**`, async (route) => {
    const url = route.request().url()

    if (url.includes('/users')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: userId, prenom: 'Sophie', nom: 'Diallo', role }]),
      })
      return
    }

    if (url.includes('/demandes')) {
      const now = new Date().toISOString()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'dem-001',
            identifiant_unique: 'C-0001',
            tel: '+2250700000000',
            type: 'nouvelle_demande',
            statut: 'a_faire',
            heure_arrivee_patiente: now,
            heure_saisie_systeme: now,
            canal: 'whatsapp',
            message_patiente: 'Bonjour, besoin de conseil',
            notes: null,
            sf_assignee: null,
            created_at: now,
          },
        ]),
      })
      return
    }

    if (url.includes('/config')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: 1, max_simultanees: 4 }]),
      })
      return
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })

  await page.route(`${BASE_URL}/realtime/**`, async (route) => {
    await route.abort()
  })
}
