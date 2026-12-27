import { expect, test } from '@playwright/test'

const QUESTION = 'question/risques-catastrophes/'
const FICHIERS = '**/donnees/communes/*.json'

test('chercher sa commune au clavier, un seul fichier chargé', async ({ page }) => {
  const charges: string[] = []
  page.on('request', (r) => r.url().includes('/donnees/communes/') && charges.push(r.url()))
  await page.goto(QUESTION)
  await page.waitForLoadState('networkidle')
  expect(charges).toEqual([])
  await page.getByLabel('Votre département').selectOption({ label: '06 Alpes-Maritimes' })
  const champ = page.getByLabel('Votre commune')
  await champ.fill('nice')
  await champ.press('Enter')
  await expect(page.locator('[data-commune-nom]')).toHaveText('Nice (Alpes-Maritimes)')
  await expect(page.locator('[data-commune-resultat]')).toContainText(/reconnue \d+\sfois en état de catastrophe naturelle/)
  await expect(page.locator('[data-commune-toile] svg')).toBeVisible()
  await expect(page).toHaveURL(/#commune=06088$/)
  expect(charges).toHaveLength(1)
  expect(charges[0]).toMatch(/06\.json$/)
})

test('l’adresse rouvre Marseille', async ({ page }) => {
  await page.goto(QUESTION + '#commune=13055')
  await expect(page.locator('[data-commune-nom]')).toHaveText('Marseille (Bouches-du-Rhône)')
  await expect(page.getByLabel('Votre commune')).toHaveValue('Marseille')
  await expect(page.getByLabel('Votre département')).toHaveValue('13')
})

test('des saisies incomplètes ou inconnues reçoivent un message clair', async ({ page }) => {
  await page.goto(QUESTION)
  const [champ, resultat] = [page.getByLabel('Votre commune'), page.locator('[data-commune-resultat]')]
  await champ.fill('Nice')
  await champ.press('Enter')
  await expect(resultat).toHaveText('Choisissez d\'abord votre département.')
  await page.getByLabel('Votre département').selectOption('33')
  await champ.press('Enter')
  await expect(resultat).toContainText('Aucune commune « Nice » dans ce département')
  await champ.fill('Saint-Ém')
  await champ.press('Enter')
  await expect(resultat).toContainText('Saint-Émilion')
  await page.goto(QUESTION + '#commune=99999')
  await expect(page.locator('[data-commune-nom]')).toBeHidden()
})

test('changer de département efface l’ancienne réponse', async ({ page }) => {
  await page.goto(QUESTION + '#commune=13055')
  await expect(page.locator('[data-commune-nom]')).toBeVisible()
  await page.getByLabel('Votre département').selectOption('75')
  await expect(page.locator('[data-commune-nom]')).toBeHidden()
  await expect(page.locator('[data-commune-toile] svg')).toHaveCount(0)
})

test('le fichier en panne se redemande', async ({ page }) => {
  await page.route(FICHIERS, (r) => r.abort())
  await page.goto(QUESTION)
  await page.getByLabel('Votre département').selectOption('13')
  const champ = page.getByLabel('Votre commune')
  await champ.fill('Marseille')
  await champ.press('Enter')
  await expect(page.locator('[data-commune-resultat]')).toContainText("n'a pas pu être chargée")
  await page.unroute(FICHIERS)
  await champ.press('Enter')
  await expect(page.locator('[data-commune-nom]')).toHaveText('Marseille (Bouches-du-Rhône)')
})

test('une réponse en retard ne s’affiche pas après un changement d’avis', async ({ page }) => {
  let liberer = () => {}
  const attente = new Promise<void>((r) => { liberer = r })
  await page.route('**/donnees/communes/13.json', async (r) => { await attente; await r.continue() })
  await page.goto(QUESTION)
  await page.getByLabel('Votre département').selectOption('13')
  const champ = page.getByLabel('Votre commune')
  await champ.fill('Marseille')
  await champ.press('Enter')
  await page.getByLabel('Votre département').selectOption('')
  const arrivee = page.waitForResponse('**/donnees/communes/13.json')
  liberer()
  await (await arrivee).finished()
  await page.waitForTimeout(200)
  await expect(page.locator('[data-commune-nom]')).toBeHidden()
  expect(page.url()).not.toContain('#commune')
})

test('la fibre de sa commune, sur la page du cuivre', async ({ page }) => {
  await page.goto('question/numerique-cuivre/')
  const zone = page.locator('[data-commune]')
  await zone.getByLabel('Votre département').selectOption('02')
  await zone.getByLabel('Votre commune').fill('cessieres suzy')
  await zone.getByRole('button', { name: 'Voir ma commune' }).click()
  await expect(zone.getByRole('status')).toContainText('Cessières-Suzy (Aisne)')
  await expect(zone.getByRole('status')).toContainText(/des \d+ logements et locaux de la commune peuvent être raccordés à la fibre/)
  await expect(zone.getByRole('status')).toContainText('La fermeture du réseau en cuivre')
  await expect(page).toHaveURL(/#commune=02153$/)
  await page.reload()
  await expect(zone.getByRole('status')).toContainText('Cessières-Suzy')
  await zone.getByLabel('Votre commune').fill('Atlantide')
  await zone.getByRole('button', { name: 'Voir ma commune' }).click()
  await expect(zone.getByRole('status')).toContainText('Aucune commune « Atlantide »')
})

test('les élections de sa commune, sur la page des listes', async ({ page }) => {
  await page.goto('question/elections-listes/')
  const zone = page.locator('[data-commune]')
  await zone.getByLabel('Votre département').selectOption('48')
  await zone.getByLabel('Votre commune').fill('mende')
  await zone.getByRole('button', { name: 'Voir ma commune' }).click()
  await expect(zone.getByRole('status')).toContainText('Mende (Lozère)')
  await expect(zone.getByRole('status')).toContainText(/Aux municipales de \d{4}, (une seule liste se présentait|\d+ listes se présentaient)\./)
  await expect(zone.getByRole('status')).toContainText(/\d+\s% des inscrits ont voté au premier tour, contre \d+\s% en France/)
  await expect(page).toHaveURL(/#commune=48095$/)
  await zone.getByLabel('Votre commune').fill('Atlantide')
  await zone.getByRole('button', { name: 'Voir ma commune' }).click()
  await expect(zone.getByRole('status')).toContainText('Aucune commune « Atlantide »')
})
