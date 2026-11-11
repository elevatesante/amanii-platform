import { test, expect } from '@playwright/test'
import { mockAuth, mockSupabaseApiEmpty, mockSupabaseSfWithData } from './helpers/auth'

test.describe('Espace Sage-Femme — Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseSfWithData(page)
  })

  test('redirige /sf vers /sf/accueil', async ({ page }) => {
    await page.goto('/sf')
    await expect(page).toHaveURL('/sf/accueil', { timeout: 10_000 })
  })

  test('affiche la navigation bottom bar', async ({ page }) => {
    await page.goto('/sf/accueil')
    const nav = page.locator('nav[aria-label="Navigation principale"]')
    await expect(nav).toBeVisible()
    await expect(nav.locator('a[aria-label="Accueil"]')).toBeVisible()
    await expect(nav.locator('a[aria-label="Téléconseils"]')).toBeVisible()
    await expect(nav.locator('a[aria-label="Profil"]')).toBeVisible()
  })

  test('navigue vers Téléconseils via la bottom bar', async ({ page }) => {
    await page.goto('/sf/accueil')
    await page.locator('a[aria-label="Téléconseils"]').click()
    await expect(page).toHaveURL('/sf/teleconseils')
    await expect(page.locator('h1')).toContainText('Téléconseils')
  })

  test('navigue vers Profil via la bottom bar', async ({ page }) => {
    await page.goto('/sf/accueil')
    await page.locator('a[aria-label="Profil"]').click()
    await expect(page).toHaveURL('/sf/profil')
  })
})

test.describe('Espace Sage-Femme — Page Accueil', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseSfWithData(page)
  })

  test("affiche le message de bienvenue avec le prénom", async ({ page }) => {
    await page.goto('/sf/accueil')
    // Le prénom est chargé depuis l'API — en mode mock il vient du profil utilisateur
    const h1 = page.locator('h1')
    await expect(h1).toBeVisible({ timeout: 8_000 })
    await expect(h1).toContainText('Bonjour')
  })

  test("affiche la section Aujourd'hui", async ({ page }) => {
    await page.goto('/sf/accueil')
    const section = page.locator('section[aria-label="Prochain téléconseil"]')
    await expect(section).toBeVisible()
  })
})

test.describe('Espace Sage-Femme — Page Téléconseils', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseSfWithData(page)
  })

  test('affiche le titre Téléconseils', async ({ page }) => {
    await page.goto('/sf/teleconseils')
    await expect(page.locator('h1')).toContainText('Téléconseils')
  })

  test('affiche une carte teleconseil quand des données sont présentes', async ({ page }) => {
    await page.goto('/sf/teleconseils')
    // Le service "Maternité" doit apparaître dans la carte
    await expect(page.locator('text=Maternité')).toBeVisible({ timeout: 8_000 })
  })

  test("affiche l'état vide quand aucun téléconseil", async ({ page }) => {
    // Surcharger le mock pour renvoyer une liste vide
    await page.route('https://supabase.amanii.chat/rest/v1/**', async (route) => {
      const url = route.request().url()
      if (url.includes('/users')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ id: '11111111-1111-1111-1111-111111111111', prenom: 'Aminata', nom: 'Koné', role: 'sage_femme' }]),
        })
        return
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })
    await page.goto('/sf/teleconseils')
    await expect(page.locator('text=Aucun téléconseil')).toBeVisible({ timeout: 8_000 })
  })

  test('ouvre le modal de confirmation à l\'acceptation', async ({ page }) => {
    await page.goto('/sf/teleconseils')
    await expect(page.locator('text=Maternité')).toBeVisible({ timeout: 8_000 })

    // ConsultDetail est toujours dans le DOM avec aria-hidden="true" — cibler aria-modal="true"
    const dialog = page.locator('[role="dialog"][aria-modal="true"]')
    const acceptBtn = page.locator('button', { hasText: 'Accepter' }).first()
    if (await acceptBtn.isVisible()) {
      await acceptBtn.click()
      await expect(dialog).toBeVisible({ timeout: 5_000 })
      await expect(dialog.locator('text=Confirmer l\'acceptation')).toBeVisible()
    }
  })

  test('ouvre le modal de refus', async ({ page }) => {
    await page.goto('/sf/teleconseils')
    await expect(page.locator('text=Maternité')).toBeVisible({ timeout: 8_000 })

    const dialog = page.locator('[role="dialog"][aria-modal="true"]')
    const refuseBtn = page.locator('button', { hasText: 'Refuser' }).first()
    if (await refuseBtn.isVisible()) {
      await refuseBtn.click()
      await expect(dialog).toBeVisible({ timeout: 5_000 })
      await expect(dialog.locator('text=Refuser le téléconseil')).toBeVisible()
    }
  })

  test('ferme le modal de confirmation avec Annuler', async ({ page }) => {
    await page.goto('/sf/teleconseils')
    await expect(page.locator('text=Maternité')).toBeVisible({ timeout: 8_000 })

    const dialog = page.locator('[role="dialog"][aria-modal="true"]')
    const acceptBtn = page.locator('button', { hasText: 'Accepter' }).first()
    if (await acceptBtn.isVisible()) {
      await acceptBtn.click()
      await expect(dialog).toBeVisible()
      await dialog.locator('button', { hasText: 'Annuler' }).click()
      await expect(dialog).not.toBeVisible({ timeout: 3_000 })
    }
  })
})

test.describe('Espace Sage-Femme — Page Profil', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'sage_femme')
    await mockSupabaseApiEmpty(page, 'sage_femme')
  })

  test('charge la page profil sans erreur', async ({ page }) => {
    await page.goto('/sf/profil')
    // La page ne doit pas afficher d'écran blanc ou d'erreur
    await expect(page.locator('body')).toBeVisible()
    // Aucune erreur JS
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.waitForTimeout(1000)
    expect(errors).toHaveLength(0)
  })
})
