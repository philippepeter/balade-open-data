import { expect, test, type Page } from '@playwright/test'

const enPanne = (page: Page, fichier: string) => page.route(`**/${fichier}`, (r) => r.abort())
const carte = (page: Page) => page.locator('svg[aria-label^="Carte du monde"]')
const PANNE = 'Les données ne se chargent pas'

/** Retient monde.json jusqu'à l'appel de la fonction rendue. */
async function retenir(page: Page, fin: 'continuer' | 'couper') {
  let liberer = () => {}
  const attente = new Promise<void>((r) => (liberer = r))
  await page.route('**/monde.json', async (r) => {
    await attente
    await (fin === 'continuer' ? r.continue() : r.abort())
  })
  return liberer
}

test('le globe revient après un indicateur en panne', async ({ page }) => {
  await enPanne(page, 'forets.json')
  await page.goto('comparer/')
  await page.getByRole('tab', { name: 'Globe' }).click()
  await expect(page.locator('.globe canvas')).toBeVisible({ timeout: 15_000 })
  await page.getByLabel('Indicateur').selectOption('Forêts')
  await expect(page.getByText(PANNE)).toBeVisible()
  await page.getByLabel('Indicateur').selectOption('Inflation')
  await expect(page.locator('.globe canvas')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(PANNE)).toHaveCount(0)
})

test('un indicateur en panne ne laisse pas les chiffres du précédent', async ({ page }) => {
  await enPanne(page, 'forets.json')
  await page.goto('comparer/')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  await page.getByLabel('Indicateur').selectOption('Forêts')
  await expect(page.getByText(PANNE)).toBeVisible()
  await page.getByRole('tab', { name: 'Classement' }).click()
  await expect(page.getByText(PANNE)).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Forêts')
  await expect(page.locator('[data-phrase]')).toBeEmpty()
  await expect(page.locator('[data-tableau] table')).toHaveCount(0)
})

test('sans WebGL, la carte en retard ne remplace pas les courbes', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  const liberer = await retenir(page, 'continuer')
  await page.goto('comparer/')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  const demande = page.waitForRequest('**/monde.json')
  await page.getByRole('tab', { name: 'Globe' }).click()
  await demande
  await page.getByRole('tab', { name: 'Courbes' }).click()
  const arrivee = page.waitForResponse('**/monde.json')
  liberer()
  await (await arrivee).finished()
  await page.waitForTimeout(300)
  await expect(carte(page)).toHaveCount(0)
  await expect(page.locator('[data-toile] svg')).toBeVisible()
})

test('une carte en panne ne remplace pas les courbes', async ({ page }) => {
  const liberer = await retenir(page, 'couper')
  await page.goto('comparer/')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  const demande = page.waitForRequest('**/monde.json')
  await page.getByRole('tab', { name: 'Carte' }).click()
  await demande
  await page.getByRole('tab', { name: 'Courbes' }).click()
  const echec = page.waitForEvent('requestfailed')
  liberer()
  await echec
  await page.waitForTimeout(300)
  await expect(page.getByText('La carte ne se charge pas')).toHaveCount(0)
  await expect(page.locator('[data-toile] svg')).toBeVisible()
})

test('changer d’indicateur ne multiplie pas les contextes WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const origine = HTMLCanvasElement.prototype.getContext
    const vus = new Set<HTMLCanvasElement>()
    Object.assign(window, { vus })
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...reste: unknown[]) {
      if (type.startsWith('webgl')) vus.add(this)
      return (origine as (...a: unknown[]) => unknown).call(this, type, ...reste)
    } as typeof origine
  })
  await page.goto('comparer/')
  await page.getByRole('tab', { name: 'Globe' }).click()
  await expect(page.locator('.globe canvas')).toBeVisible({ timeout: 15_000 })
  for (const nom of ['Forêts', 'Inflation', 'Population', 'Fécondité']) {
    await page.getByLabel('Indicateur').selectOption(nom)
    await expect(page.getByRole('heading', { name: nom })).toBeVisible()
  }
  expect(await page.evaluate(() => (window as unknown as { vus: Set<unknown> }).vus.size)).toBeLessThanOrEqual(2)
})

test('la page défile au doigt par-dessus le globe', async ({ page }) => {
  await page.goto('comparer/')
  await page.getByRole('tab', { name: 'Globe' }).click()
  await expect(page.locator('.globe canvas')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.globe canvas')).toHaveCSS('touch-action', 'pan-y')
})
