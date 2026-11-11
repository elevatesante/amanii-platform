import { test, expect } from '@playwright/test'
import { mockAuth, mockSupabaseApiEmpty, mockSupabaseCoordWithData } from './helpers/auth'

test.describe('Espace Coordinatrice — Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseCoordWithData(page)
  })

  test('redirige /coordination vers /coordination/file-attente', async ({ page }) => {
    await page.goto('/coordination')
    await expect(page).toHaveURL('/coordination/file-attente', { timeout: 10_000 })
  })

  test('affiche la sidebar de navigation (desktop)', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    // 2 nav dans le DOM (desktop + mobile drawer) — .first() cible la sidebar desktop
    const nav = page.locator('nav[aria-label="Navigation coordinatrice"]').first()
    await expect(nav).toBeVisible()
    await expect(nav.locator('text=File d\'attente')).toBeVisible()
    await expect(nav.locator('text=Téléconseils')).toBeVisible()
    await expect(nav.locator('text=Suivi')).toBeVisible()
    await expect(nav.locator('text=Sages-femmes')).toBeVisible()
    await expect(nav.locator('text=Formations')).toBeVisible()
    await expect(nav.locator('text=Statistiques')).toBeVisible()
  })

  test('navigue vers Suivi', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('nav[aria-label="Navigation coordinatrice"]').first().locator('text=Suivi').click()
    await expect(page).toHaveURL('/coordination/suivi')
    await expect(page.locator('[data-testid="suivi-page"]')).toBeVisible({ timeout: 8_000 })
  })

  test('navigue vers Sages-femmes', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('nav[aria-label="Navigation coordinatrice"]').first().locator('text=Sages-femmes').click()
    await expect(page).toHaveURL('/coordination/sages-femmes')
  })

  test('navigue vers Statistiques', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('nav[aria-label="Navigation coordinatrice"]').first().locator('text=Statistiques').click()
    await expect(page).toHaveURL('/coordination/statistiques')
  })
})

test.describe('Espace Coordinatrice — File d\'attente', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseCoordWithData(page)
  })

  test('affiche le titre File d\'attente', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await expect(page.locator('h1')).toContainText("File d'attente")
  })

  test('affiche le bouton Nouvelle demande', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    const btn = page.locator('button', { hasText: 'Nouvelle demande' })
    await expect(btn).toBeVisible()
  })

  test('affiche une demande quand des données sont présentes', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await expect(page.locator('text=C-0001')).toBeVisible({ timeout: 8_000 })
  })

  test('affiche l\'état vide quand aucune demande', async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseApiEmpty(page, 'coordinatrice')
    await page.goto('/coordination/file-attente')
    // Deux éléments contiennent "Aucune demande" → utiliser first()
    await expect(page.locator('text=Aucune demande').first()).toBeVisible({ timeout: 8_000 })
  })
})

test.describe('Espace Coordinatrice — Modal Nouvelle demande', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseCoordWithData(page)
  })

  test('ouvre la modal au clic sur Nouvelle demande', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const modal = page.locator('[role="dialog"][aria-label="Nouvelle demande"]')
    await expect(modal).toBeVisible({ timeout: 5_000 })
    await expect(modal.locator('h2')).toContainText('Nouvelle demande')
  })

  test('ferme la modal avec le bouton Annuler', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const modal = page.locator('[role="dialog"][aria-label="Nouvelle demande"]')
    await expect(modal).toBeVisible()

    await modal.locator('button', { hasText: 'Annuler' }).click()
    await expect(modal).not.toBeVisible({ timeout: 3_000 })
  })

  test('ferme la modal avec la touche Escape', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const modal = page.locator('[role="dialog"][aria-label="Nouvelle demande"]')
    await expect(modal).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(modal).not.toBeVisible({ timeout: 3_000 })
  })

  test('affiche les erreurs si le formulaire est soumis vide', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const modal = page.locator('[role="dialog"][aria-label="Nouvelle demande"]')
    await expect(modal).toBeVisible()

    // Cliquer sur Créer la demande sans remplir les champs
    await modal.locator('button', { hasText: 'Créer la demande' }).click()

    // Des messages d'erreur doivent apparaître (plusieurs alerts → .first())
    await expect(modal.locator('[role="alert"]').first()).toBeVisible({ timeout: 3_000 })
  })

  test('affiche les champs obligatoires avec validation', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const modal = page.locator('[role="dialog"][aria-label="Nouvelle demande"]')
    await expect(modal).toBeVisible()

    // Vérifier la présence des champs
    await expect(modal.locator('#nd-tel')).toBeVisible()
    await expect(modal.locator('#nd-heure')).toBeVisible()
    await expect(modal.locator('#nd-canal')).toBeVisible()
    await expect(modal.locator('#nd-message')).toBeVisible()

    // Erreur numéro patiente
    await modal.locator('button', { hasText: 'Créer la demande' }).click()
    await expect(modal.locator('#nd-tel-error')).toContainText('obligatoire')

    // Remplir le numéro et revalider
    await modal.locator('#nd-tel').fill('+225 07 00 00 00')
    await modal.locator('button', { hasText: 'Créer la demande' }).click()
    // L'erreur tel doit disparaître, mais heure reste
    await expect(modal.locator('#nd-heure-error')).toBeVisible()
  })

  test('les options du select canal sont présentes', async ({ page }) => {
    await page.goto('/coordination/file-attente')
    await page.locator('button', { hasText: 'Nouvelle demande' }).click()

    const select = page.locator('#nd-canal')
    await expect(select.locator('option', { hasText: 'WhatsApp' })).toBeDefined()
    await expect(select.locator('option', { hasText: 'Messenger' })).toBeDefined()
    await expect(select.locator('option', { hasText: 'Appel téléphonique' })).toBeDefined()
  })
})

test.describe('Espace Coordinatrice — Page Suivi', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'coordinatrice')
    await mockSupabaseApiEmpty(page, 'coordinatrice')
  })

  test('affiche le titre Suivi', async ({ page }) => {
    await page.goto('/coordination/suivi')
    await expect(page.locator('h1')).toContainText('Suivi')
  })

  test('affiche le sélecteur de période', async ({ page }) => {
    await page.goto('/coordination/suivi')
    const select = page.locator('select[aria-label="Filtrer par période"]')
    await expect(select).toBeVisible()
  })

  test('affiche les inputs date quand la période personnalisée est sélectionnée', async ({ page }) => {
    await page.goto('/coordination/suivi')

    const select = page.locator('select[aria-label="Filtrer par période"]')
    await select.selectOption('personnalisee')

    await expect(page.locator('input[aria-label="Date de début"]')).toBeVisible()
    await expect(page.locator('input[aria-label="Date de fin"]')).toBeVisible()
  })

  test('les inputs date disparaissent quand on rechange la période', async ({ page }) => {
    await page.goto('/coordination/suivi')

    const select = page.locator('select[aria-label="Filtrer par période"]')
    await select.selectOption('personnalisee')
    await expect(page.locator('input[aria-label="Date de début"]')).toBeVisible()

    await select.selectOption('mois')
    await expect(page.locator('input[aria-label="Date de début"]')).not.toBeVisible()
  })
})
