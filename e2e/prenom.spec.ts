import { expect, test } from '@playwright/test'

const QUESTION = 'question/population-prenoms/'
const FICHIER = '**/donnees/prenoms.json'

test('chercher son prénom au clavier', async ({ page }) => {
  await page.goto(QUESTION)
  const champ = page.getByLabel('Votre prénom')
  await champ.focus()
  await champ.fill('lea')
  await champ.press('Enter')
  const resultat = page.locator('[data-prenom-resultat]')
  await expect(resultat).toContainText(/Filles : Léa ou Lea a connu son record en 2001/)
  await expect(page.locator('[data-prenom-toile] svg')).toBeVisible()
  await expect(page).toHaveURL(/#prenom=lea$/)
  await page.locator('[data-prenom] summary').click()
  await expect(page.locator('[data-prenom] tbody tr')).toHaveCount(126)
  await expect(page.locator('[data-prenom] tbody tr').filter({ hasText: '1950' })).toContainText('non disponible')
})

test('l’adresse rouvre le même prénom', async ({ page }) => {
  await page.goto(QUESTION + '#prenom=Camille')
  await expect(page.getByLabel('Votre prénom')).toHaveValue('Camille')
  await expect(page.locator('[data-prenom] .legende li')).toHaveText(['Filles', 'Garçons'])
  await expect(page.locator('[data-prenom-toile] .trace-ligne path')).toHaveCount(2)
})

test('un prénom absent, puis un champ vide', async ({ page }) => {
  await page.goto(QUESTION)
  const [champ, resultat] = [page.getByLabel('Votre prénom'), page.locator('[data-prenom-resultat]')]
  await champ.fill('lea')
  await champ.press('Enter')
  await champ.fill('Xylophone <b>')
  await champ.press('Enter')
  await expect(resultat).toHaveText(/« Xylophone <b> » n'a jamais été dans les 100 premiers prénoms de l'année depuis 1900\./)
  await expect(page.locator('[data-prenom-toile] svg')).toHaveCount(0)
  await champ.fill('  ')
  await champ.press('Enter')
  await expect(resultat).toHaveText('Écrivez un prénom pour voir sa courbe.')
})

test('la saisie ne quitte pas le navigateur', async ({ page }) => {
  const demandes: string[] = []
  await page.goto(QUESTION)
  await page.getByLabel('Votre prénom').focus()
  await page.waitForLoadState('networkidle')
  page.on('request', (r) => demandes.push(r.url()))
  await page.getByLabel('Votre prénom').fill('Zoé')
  await page.getByLabel('Votre prénom').press('Enter')
  await expect(page.locator('[data-prenom-toile] svg')).toBeVisible()
  // Le navigateur redemande l'icône du site quand l'adresse change.
  expect(demandes.filter((u) => !u.endsWith('/favicon.svg'))).toEqual([])
  expect(demandes.filter((u) => /zo/i.test(u))).toEqual([])
})

test('la liste en panne se redemande', async ({ page }) => {
  await page.route(FICHIER, (r) => r.abort())
  await page.goto(QUESTION)
  const champ = page.getByLabel('Votre prénom')
  await champ.fill('lea')
  await champ.press('Enter')
  await expect(page.locator('[data-prenom-resultat]')).toHaveText("La liste des prénoms n'a pas pu être chargée. Vérifiez votre connexion, puis réessayez.")
  await page.unroute(FICHIER)
  await champ.press('Enter')
  await expect(page.locator('[data-prenom-toile] svg')).toBeVisible()
})
