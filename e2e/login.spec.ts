import { test, expect } from '@playwright/test'
import { mockAuth, mockSupabaseApiEmpty } from './helpers/auth'

test.describe('Page de connexion', () => {
  test('affiche le formulaire de connexion', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('h1')).toContainText('Connexion')
    await expect(page.locator('#email')).toBeVisible()
    await expect(page.locator('#password')).toBeVisible()
    await expect(page.locator('button[type="submit"]')).toContainText('Se connecter')
  })

  test('affiche les labels Identifiant et Mot de passe', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('label[for="email"]')).toContainText('Identifiant')
    await expect(page.locator('label[for="password"]')).toContainText('Mot de passe')
  })

  test('affiche une erreur si email vide et soumission', async ({ page }) => {
    await page.goto('/login')
    // HTML5 validation bloque la soumission si les champs required sont vides
    // On vérifie que le bouton est présent et cliquable
    const btn = page.locator('button[type="submit"]')
    await expect(btn).toBeEnabled()
    await btn.click()
    // Le formulaire HTML5 doit bloquer sans remplir les champs
    // La page reste sur /login
    await expect(page).toHaveURL('/login')
  })

  test('affiche une erreur avec des identifiants incorrects', async ({ page }) => {
    // Intercepter l'appel auth pour simuler une erreur
    await page.route('https://supabase.amanii.chat/auth/v1/token*', async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
      })
    })

    await page.goto('/login')
    await page.fill('#email', 'mauvais@email.com')
    await page.fill('#password', 'mauvais_mot_de_passe')
    await page.click('button[type="submit"]')

    // Un message d'erreur doit apparaître
    const error = page.locator('[role="alert"]')
    await expect(error).toBeVisible({ timeout: 8_000 })
  })

  test('le bouton affiche un spinner pendant la connexion', async ({ page }) => {
    // Intercepter pour bloquer la réponse un instant
    await page.route('https://supabase.amanii.chat/auth/v1/token*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500))
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'invalid_grant' }),
      })
    })

    await page.goto('/login')
    await page.fill('#email', 'test@email.com')
    await page.fill('#password', 'password')
    await page.click('button[type="submit"]')

    // Pendant le chargement, le bouton doit être désactivé
    const btn = page.locator('button[type="submit"]')
    await expect(btn).toBeDisabled()
    await expect(btn).toContainText('Connexion...')
  })

  test('redirige vers / après une connexion réussie SF', async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseApiEmpty(page, 'sage_femme')

    await page.goto('/login')

    // Avec une session déjà en localStorage, la page login redirige
    await expect(page).toHaveURL(/\/(sf|$)/, { timeout: 10_000 })
  })

  test('une route inconnue redirige vers /login', async ({ page }) => {
    await page.goto('/route-qui-nexiste-pas')
    await expect(page).toHaveURL('/login')
  })
})

test.describe('Guards de navigation', () => {
  test('/sf sans session → redirige vers /login', async ({ page }) => {
    // S'assurer que le localStorage est vide (pas de session)
    await page.goto('/sf/accueil')
    await expect(page).toHaveURL('/login', { timeout: 8_000 })
  })

  test('/coordination sans session → redirige vers /login', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await expect(page).toHaveURL('/login', { timeout: 8_000 })
  })

  test('/admin sans session → redirige vers /login', async ({ page }) => {
    await page.goto('/admin')
    await expect(page).toHaveURL('/login', { timeout: 8_000 })
  })

  test('SF ne peut pas accéder à /coordination', async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseApiEmpty(page, 'sage_femme')
    await page.goto('/coordination/file-attente')
    await expect(page).toHaveURL('/unauthorized', { timeout: 8_000 })
  })

  test('coordinatrice ne peut pas accéder à /sf', async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseApiEmpty(page, 'coordinatrice')
    await page.goto('/sf/accueil')
    await expect(page).toHaveURL('/unauthorized', { timeout: 8_000 })
  })
})
