import { test, expect } from '@playwright/test'
import { mockAuth, mockSupabaseApiEmpty } from './helpers/auth'

test.describe('Espace Admin', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuth(page, 'admin')
    await mockSupabaseApiEmpty(page, 'admin')
  })

  test('charge la page admin sans erreur', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto('/admin')
    await expect(page.locator('body')).toBeVisible({ timeout: 8_000 })

    // Aucune erreur JS critique
    expect(errors).toHaveLength(0)
  })

  test('redirige /admin vers l\'espace admin', async ({ page }) => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin/, { timeout: 8_000 })
  })
})
