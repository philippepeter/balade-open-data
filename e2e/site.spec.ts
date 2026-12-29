import { readdirSync, readFileSync } from 'node:fs'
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

/** Nombre de questions publiées par thème. */
const PAR_THEME = new Map<string, number>()
const DATEES = new Set<string>()
for (const f of readdirSync('data/questions')) {
  const { theme, titre, graphique } = JSON.parse(readFileSync(`data/questions/${f}`, 'utf8')) as { theme: string; titre: string; graphique: { axeX: string } }
  if (/^(Année|Rentrée|Trimestre|Mois)/.test(graphique.axeX)) DATEES.add(titre)
  PAR_THEME.set(theme, (PAR_THEME.get(theme) ?? 0) + 1)
}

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

const sansWebGL = (page: Page) => page.addInitScript(() => {
  const origine = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...reste: unknown[]) {
    return type.startsWith('webgl') ? null : (origine as (...a: unknown[]) => unknown).call(this, type, ...reste)
  } as typeof origine
})

test('l’accueil montre les pays en relief, et le mouvement s’arrête', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('[data-zone] canvas')).toBeVisible()
  await expect(page.locator('[data-zone] svg')).toBeHidden()
  await expect(page.locator('[data-detail]')).toContainText('France')
  const nom = page.locator('[data-zone] .nom').first()
  const place = () => nom.getAttribute('style')
  const avant = await place()
  await expect.poll(place).not.toBe(avant)
  await page.getByRole('button', { name: 'Arrêter le mouvement' }).click()
  await expect(page.getByRole('button', { name: 'Reprendre le mouvement' })).toBeVisible()
  await page.waitForTimeout(700)
  const arret = await place()
  await page.waitForTimeout(400)
  expect(await place()).toBe(arret)
  await sansDebordement(page)
})

test('le relief de l’accueil se lit au clavier', async ({ page }) => {
  await page.goto('./')
  const annee = page.getByRole('slider', { name: 'Année' })
  await annee.focus()
  await annee.press('Home')
  await expect(page.locator('[data-detail]')).toHaveText('de CO₂ par habitant, France, 1990')
  const avant = await page.locator('[data-valeur]').textContent()
  await page.getByRole('combobox', { name: 'Pays' }).selectOption('Inde')
  await expect(page.locator('[data-detail]')).toHaveText('de CO₂ par habitant, Inde, 1990')
  expect(await page.locator('[data-valeur]').textContent()).not.toBe(avant)
})

test('sans WebGL, un dessin fixe remplace le relief', async ({ page }) => {
  await sansWebGL(page)
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Pays' }).selectOption('Japon')
  await expect(page.locator('[data-detail]')).toContainText('Japon')
  await expect(page.locator('[data-zone] svg')).toBeVisible()
  await expect(page.locator('[data-zone] canvas')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Arrêter le mouvement' })).toBeHidden()
})

test('le relief ne bouge pas si le visiteur a réduit les animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  await expect(page.locator('[data-zone] canvas')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Arrêter le mouvement' })).toBeHidden()
  const nom = page.locator('[data-zone] .nom').first()
  await expect(nom).toHaveAttribute('style', /translate/)
  const place = await nom.getAttribute('style')
  await page.waitForTimeout(400)
  expect(await nom.getAttribute('style')).toBe(place)
})

test('toucher une barre lit sa valeur', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('[data-zone] canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Arrêter le mouvement' }).click()
  // Les barres mettent un instant à sortir du sol.
  await expect(async () => {
    await page.locator('[data-zone]').scrollIntoViewIfNeeded()
    const cadre = (await page.locator('[data-zone]').boundingBox())!
    await page.mouse.click(cadre.x + cadre.width * 0.45, cadre.y + cadre.height * 0.4)
    await expect(page.locator('[data-detail]')).not.toContainText('France', { timeout: 200 })
  }).toPass()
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
  expect(PAR_THEME.size).toBe(29)
  for (const [theme, questions] of PAR_THEME) {
    await page.goto(`theme/${theme}/`)
    await expect(page.locator('[data-graphique] svg'), theme).toHaveCount(questions)
    await expect(page.locator('[data-graphique] table'), theme).toHaveCount(questions)
    await sansDebordement(page)
  }
})

for (const largeur of [360, 1200])
  test(`les pages de Circuler et se connecter tiennent dans ${largeur} px, sans erreur`, async ({ page }) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    await page.setViewportSize({ width: largeur, height: 800 })
    for (const theme of ['transports', 'numerique', 'territoires']) {
      await page.goto(`theme/${theme}/`)
      await expect(page.locator('[data-graphique] svg'), theme).toHaveCount(PAR_THEME.get(theme)!)
      await sansDebordement(page)
    }
    await page.goto('question/numerique-cuivre/#commune=75056')
    await expect(page.locator('[data-commune-resultat]')).toContainText('par étapes')
    await sansDebordement(page)
    expect(erreurs).toEqual([])
  })

for (const largeur of [360, 1200])
  test(`les pages de La planète tiennent dans ${largeur} px`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 800 })
    for (const theme of ['eau', 'nature', 'risques', 'agriculture']) {
      await page.goto(`theme/${theme}/`)
      await expect(page.locator('[data-graphique] svg'), theme).toHaveCount(PAR_THEME.get(theme)!)
      await sansDebordement(page)
    }
    await page.goto('question/risques-catastrophes/#commune=06088')
    await expect(page.locator('[data-commune-toile] svg')).toBeVisible()
    await sansDebordement(page)
  })

for (const largeur of [360, 1200])
  test(`les pages de Sortir et découvrir tiennent dans ${largeur} px, sans erreur`, async ({ page }) => {
    const erreurs: string[] = []
    page.on('pageerror', (e) => erreurs.push(e.message))
    await page.setViewportSize({ width: largeur, height: 800 })
    for (const theme of ['culture', 'sport', 'tourisme', 'monde']) {
      await page.goto(`theme/${theme}/`)
      await expect(page.locator('[data-graphique] svg'), theme).toHaveCount(PAR_THEME.get(theme)!)
      await sansDebordement(page)
    }
    await page.goto('question/tourisme-autour/#commune=75056')
    await expect(page.locator('[data-commune-resultat]')).toContainText('cinémas')
    await sansDebordement(page)
    expect(erreurs).toEqual([])
  })

test('la liste des thèmes en montre 29, tous ouverts', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(["Les thèmes en un coup d'œil", "Et ailleurs, c'est comment ?", 'Tous les thèmes'])
  await expect(page.locator('.univers').getByRole('link')).toHaveCount(29)
  await expect(page.locator('main')).not.toContainText(/bientôt/i)
})

test('un taux annonce ce qu’il mesure, pas un nombre total', async ({ page }) => {
  await page.goto('question/entreprises-creations/')
  await expect(page.locator('.mesure')).toHaveText(/^Créations pour 10.000 habitants$/)
  await expect(page.locator('[data-toile] svg')).toBeVisible()
  await expect(page.locator('[data-toile] svg')).not.toContainText('créations')
})

test('l’accueil range les thèmes ouverts par univers', async ({ page }) => {
  await page.goto('./')
  const ouverts = page.locator('#themes')
  await expect(ouverts.getByRole('link')).toHaveCount(PAR_THEME.size)
  await expect(ouverts.getByRole('heading', { level: 3 })).toHaveText(['Vivre et apprendre', "L'économie", 'La planète', 'Circuler et se connecter', 'La vie publique', 'Sortir et découvrir'])
  const vivre = ouverts.locator(':has(> h3)').filter({ has: page.getByRole('heading', { name: 'Vivre et apprendre' }) })
  await expect(vivre.getByRole('link')).toHaveCount(6)
  // Une petite courbe ne relie que des dates, jamais des catégories.
  for (const titre of await ouverts.locator('.question').allTextContents()) expect(DATEES).toContain(titre.replace(/\u2060/g, '').replace(/\u00a0/g, ' '))
  const planete = ouverts.locator(':has(> h3)').filter({ has: page.getByRole('heading', { name: 'La planète' }) })
  await expect(planete.getByRole('link')).toHaveCount(6)
  const circuler = ouverts.locator(':has(> h3)').filter({ has: page.getByRole('heading', { name: 'Circuler et se connecter' }) })
  await expect(circuler.getByRole('link')).toHaveCount(3)
  const publique = ouverts.locator(':has(> h3)').filter({ has: page.getByRole('heading', { name: 'La vie publique' }) })
  await expect(publique.getByRole('link')).toHaveCount(3)
  const sortir = ouverts.locator(':has(> h3)').filter({ has: page.getByRole('heading', { name: 'Sortir et découvrir' }) })
  await expect(sortir.getByRole('link')).toHaveCount(4)
  // Le chiffre d'une carte répond à la question posée au-dessus.
  await expect(vivre.locator('li').filter({ hasText: 'Combien de jeunes ont le bac' })).toContainText("d'une génération a le bac")
  await expect(vivre.locator('li').filter({ hasText: 'la même retraite' })).toContainText('de retraite brute moyenne pour les femmes')
  await sansDebordement(page)
  await ouverts.getByRole('link', { name: /Croissance/ }).click()
  const suites = page.locator('main').getByRole('link', { name: /^(Entreprises|Commerce extérieur)$/ })
  await expect(suites).toHaveCount(2)
})

test('les noms des barres ne se chevauchent pas et restent à gauche des barres', async ({ page }, { project }) => {
  if (project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 })
  for (const theme of PAR_THEME.keys()) {
    await page.goto(`theme/${theme}/`)
    await expect(page.locator('[data-graphique] svg').first()).toBeVisible()
    const chevauchements = await page.locator('[data-toile] svg').evaluateAll((svgs) => svgs.flatMap((svg) => {
      const noms = [...svg.querySelectorAll('.noms text')].map((t) => t.getBoundingClientRect()).sort((a, b) => a.top - b.top)
      const barres = [...svg.querySelectorAll('[aria-label="bar"] :is(rect, path)')].map((b) => b.getBoundingClientRect())
      const recouverts = noms.filter((n) => barres.some((b) => b.left < n.right && b.top < n.bottom && b.bottom > n.top))
      return [...noms.slice(1).filter((n, i) => n.top < noms[i]!.bottom - 1), ...recouverts].map((n) => svg.closest('[data-graphique]')!.id + ' ' + Math.round(n.top))
    }))
    expect(chevauchements, theme).toEqual([])
    await sansDebordement(page)
  }
})

test('la place d’un graphique est réservée avant son dessin', async ({ page }, { project }) => {
  if (project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 })
  for (const theme of PAR_THEME.keys()) {
    await page.goto(`theme/${theme}/`)
    await expect(page.locator('[data-graphique] svg').first()).toBeVisible()
    const sauts = await page.locator('[data-toile][style]').evaluateAll((toiles) => toiles.flatMap((t) => {
      const saut = t.querySelector('svg')!.getBoundingClientRect().height - parseFloat(getComputedStyle(t).minHeight)
      return saut > 1 ? [`${t.closest('figure')!.getAttribute('aria-label')} : ${Math.round(saut)}`] : []
    }))
    expect(sauts, theme).toEqual([])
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

test('la dette se lit aussi en montant, et seulement elle', async ({ page }) => {
  await page.goto('comparer/?i=dette&p=FRA,USA')
  await expect(page.locator('[data-montants]')).toHaveText(/^En dollars \(\d{4}\)\s: États-Unis, [\d\s]+milliards\s; France, [\d\s]+milliards\.$/)
  await page.getByText('Voir les chiffres').click()
  await expect(page.locator('[data-tableau] tbody tr').first()).toContainText(/%\sdu PIB.*milliards de dollars/)
  await expect(page.locator('[data-tableau] small').first()).toHaveCSS('display', 'block')
  await sansDebordement(page)
  await page.getByLabel('Indicateur').selectOption('Inflation')
  await expect(page.getByRole('heading', { name: 'Inflation' })).toBeVisible()
  await expect(page.locator('[data-montants]')).toBeHidden()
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
  await sansWebGL(page)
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

test('deux jeux de données donnent deux liens', async ({ page }) => {
  await page.goto('question/entreprises-creations/')
  const liens = page.locator('figcaption a')
  await expect(liens).toHaveCount(2)
  const [un, deux] = await liens.evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href))
  expect(un).not.toBe(deux)
  await page.goto('sources/')
  await expect(page.locator(`.sources a[href="${deux}"]`)).toHaveCount(1)
})

test('sur téléphone, le nom du site et « Surprends-moi » tiennent sur une ligne', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('./')
  const [site, bouton] = await Promise.all([page.locator('.site').boundingBox(), page.getByRole('button', { name: 'Surprends-moi' }).boundingBox()])
  expect(bouton!.y).toBeLessThan(site!.y + site!.height)
})
test('chaque univers a son propre dessin, présent aussi sur ses thèmes', async ({ page }) => {
  await page.goto('./')
  const dessins = await page.locator('.univers h3 svg.balise').evaluateAll((els) => els.map((e) => e.innerHTML))
  expect(dessins).toHaveLength(6)
  expect(new Set(dessins).size).toBe(6)
  await page.goto('theme/energie/')
  expect(await page.locator('h1 svg.balise').innerHTML()).toBe(dessins[2])
})
