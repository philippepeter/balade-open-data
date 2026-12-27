import { expect, test as base, type Page } from '@playwright/test'

/** Toute erreur de console fait échouer le test. */
const test = base.extend<{ erreurs: string[] }>({
  erreurs: [async ({ page }, use) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()) })
    await use(erreurs)
    expect(erreurs).toEqual([])
  }, { auto: true }],
})

const sansDebordement = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

test('de l’accueil à une question', async ({ page }) => {
  await page.goto('./')
  await sansDebordement(page)
  await page.locator('#themes').getByRole('link', { name: /Énergie/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Énergie')
  await expect(page.locator('[data-graphique] svg')).toHaveCount(4)
  await sansDebordement(page)
  await page.getByRole('link', { name: /À quelle heure/ }).click()
  await expect(page).toHaveURL(/question\/energie-heure-de-pointe\/$/)
  await expect(page.getByText('Source :')).toBeVisible()
  await expect(page.getByText(/Données collectées le \d+/)).toBeVisible()
  await page.getByText('Voir les chiffres').click()
  await expect(page.getByRole('row')).toHaveCount(49)
  await sansDebordement(page)
})

test('le relief se parcourt au clavier', async ({ page }) => {
  await page.goto('./')
  const curseur = page.getByRole('slider')
  await curseur.focus()
  await curseur.press('Home')
  await expect(page.locator('[data-heure]')).toHaveText('à 0 h')
})

test('Surprends-moi change toujours de question', async ({ page }) => {
  await page.goto('question/climat-gel/')
  await page.getByRole('button', { name: 'Surprends-moi' }).click()
  await expect(page).not.toHaveURL(/climat-gel/)
  await expect(page).toHaveURL(/question\//)
  await expect(page.locator('[data-graphique] svg')).toBeVisible()
})

test('la Moselle est non disponible, pas à zéro', async ({ page }) => {
  await page.goto('question/immobilier-evolution/')
  await page.getByLabel('Lieu').selectOption('Moselle')
  await expect(page.getByText('Moselle : prix non disponible')).toBeVisible()
  await page.getByText('Voir les chiffres').click()
  await expect(page.getByRole('cell', { name: 'non disponible' })).toHaveCount(20)
  await page.getByLabel('Lieu').selectOption('Paris')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
})

test('chaque graphique a son tableau', async ({ page }) => {
  for (const theme of ['energie', 'immobilier', 'climat']) {
    await page.goto(`theme/${theme}/`)
    await expect(page.locator('[data-graphique] svg')).toHaveCount(4)
    await expect(page.locator('[data-graphique] table')).toHaveCount(4)
    await sansDebordement(page)
  }
})

test('les noms des barres ne se chevauchent pas', async ({ page }) => {
  for (const theme of ['croissance', 'prix']) {
    await page.goto(`theme/${theme}/`)
    await expect(page.locator('[data-graphique] svg').first()).toBeVisible()
    await expect(page.locator('.noms text').first()).toBeVisible()
    const chevauchements = await page.locator('[data-toile] svg').evaluateAll((svgs) => svgs.flatMap((svg) => {
      const noms = [...svg.querySelectorAll('.noms text')].map((t) => t.getBoundingClientRect()).sort((a, b) => a.top - b.top)
      return noms.slice(1).filter((n, i) => n.top < noms[i]!.bottom - 3)
    }))
    expect(chevauchements, theme).toHaveLength(0)
  }
})

test('une comparaison se retrouve par son adresse', async ({ page }) => {
  await page.goto('comparer/')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  await page.getByLabel('Indicateur').selectOption('Inflation')
  await page.getByLabel(/Ajouter un pays/).fill('japon')
  await page.getByRole('button', { name: 'Ajouter' }).click()
  await expect(page).toHaveURL(/i=inflation&p=FRA,DEU,ESP,ITA,JPN$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Inflation' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retirer Japon' })).toBeVisible()
  await sansDebordement(page)
})

test('une adresse fausse reste utilisable', async ({ page }) => {
  await page.goto('comparer/?i=rien&p=ZZZ,FRA')
  await expect(page.getByRole('heading', { name: 'Espérance de vie' })).toBeVisible()
  await expect(page.locator('[data-pays] button')).toHaveCount(1)
  await page.getByRole('button', { name: 'Retirer France' }).click()
  await expect(page.getByRole('status')).toHaveText('Gardez au moins un pays.')
})

test('classement et carte', async ({ page }) => {
  await page.goto('comparer/?i=croissance&p=FRA')
  await page.getByRole('tab', { name: 'Classement' }).click()
  await expect(page.getByRole('list', { name: 'Rang des pays choisis' }).getByRole('listitem')).toHaveText(/France/)
  await sansDebordement(page)
  await page.getByRole('tab', { name: 'Carte' }).click()
  await expect(page.getByRole('img', { name: /Carte du monde/ }).or(page.locator('svg[aria-label^="Carte du monde"]')).first()).toBeVisible()
  await sansDebordement(page)
})

test('le globe ne se charge qu’à l’ouverture, puis suit l’indicateur', async ({ page }) => {
  const globe: string[] = []
  page.on('request', (r) => { if (/globe\.[^/]*js/.test(r.url())) globe.push(r.url()) })
  await page.goto('comparer/')
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  expect(globe).toEqual([])
  await page.getByRole('tab', { name: 'Globe' }).click()
  await expect(page.locator('.globe canvas')).toBeVisible({ timeout: 15_000 })
  expect(globe.length).toBeGreaterThan(0)
  await page.getByLabel('Indicateur').selectOption('Forêts')
  await expect(page.locator('.echelle')).toContainText('% du territoire')
  await expect(page.locator('.globe canvas')).toHaveCount(1)
  await page.getByRole('tab', { name: 'Courbes' }).click()
  await expect(page.locator('.globe')).toHaveCount(0)
  await expect(page.locator('[data-toile] svg')).toBeVisible()
})

test('sans WebGL, la carte remplace le globe', async ({ page }) => {
  await page.addInitScript(() => {
    const origine = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...reste: unknown[]) {
      return type.startsWith('webgl') ? null : (origine as (...a: unknown[]) => unknown).call(this, type, ...reste)
    } as typeof origine
  })
  await page.goto('comparer/')
  await page.getByRole('tab', { name: 'Globe' }).click()
  await expect(page.getByText("Le globe 3D n'est pas disponible")).toBeVisible()
  await expect(page.locator('svg[aria-label^="Carte du monde"]')).toBeVisible()
})

test('sans animation si le visiteur les désactive', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('theme/climat/')
  await expect(page.locator('[data-graphique] svg')).toHaveCount(4)
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
})

test('les sources sont citées', async ({ page }) => {
  await page.goto('sources/')
  for (const nom of ['éCO2mix', 'Statistiques DVF', 'Météo-France', 'FMI', 'Ember']) await expect(page.getByRole('link', { name: new RegExp(nom) }).first()).toBeVisible()
  await sansDebordement(page)
})
