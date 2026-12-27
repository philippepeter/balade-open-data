import { build } from 'esbuild'
import { expect, test, type Page } from '@playwright/test'
import type { Point, Question } from '../src/modele.ts'

declare const Trace: typeof import('../src/scripts/trace.ts')

let script = ''
test.beforeAll(async () => {
  const { outputFiles } = await build({ entryPoints: ['src/scripts/trace.ts'], bundle: true, format: 'iife', globalName: 'Trace', write: false })
  script = outputFiles[0]!.text
})

async function tracer(page: Page, graphique: Question['graphique'], points: Point[], largeur: number) {
  await page.goto('about:blank')
  await page.setContent('<style>:root{--serie-1:rgb(0,0,255);--serie-2:rgb(255,0,0);--encre:#000}body{margin:0;font:16px sans-serif}</style><div id="t"></div>')
  await page.addScriptTag({ content: script })
  await page.evaluate(([g, p, l]) => document.querySelector('#t')!.append(Trace.dessiner(g, p, l, 'essai')!), [graphique, points, largeur] as const)
}
const boites = (page: Page, selecteur: string) =>
  page.locator(selecteur).evaluateAll((els) => els.map((e) => {
    const { left, right, top, bottom } = e.getBoundingClientRect()
    return { left, right, top, bottom, texte: e.textContent ?? '', fond: getComputedStyle(e).fill, trait: getComputedStyle(e).stroke }
  }))
async function dansLeCadre(page: Page, largeur: number) {
  for (const b of await boites(page, 'svg text')) {
    expect(b.left, b.texte).toBeGreaterThanOrEqual(0)
    expect(b.right, b.texte).toBeLessThanOrEqual(largeur + 1)
  }
}

const deuxSeries = ['2023', '2024', '2025'].flatMap((x, i) => [{ x, y: 10 + i, serie: 'Femmes' }, { x, y: 20 - i, serie: 'Hommes' }])

for (const largeur of [360, 900]) {
  test(`${largeur} px : deux séries donnent deux courbes`, async ({ page }) => {
    await tracer(page, { type: 'courbe', unite: '€', axeX: 'Année' }, deuxSeries, largeur)
    const lignes = await boites(page, '.trace-ligne path')
    expect(lignes.map((l) => l.trait)).toEqual(['rgb(0, 0, 255)', 'rgb(255, 0, 0)'])
    await dansLeCadre(page, largeur)
  })

  test(`${largeur} px : une courbe mensuelle n’a pas de repère en double`, async ({ page }) => {
    const mois = Array.from({ length: 322 }, (_, i) => ({ x: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, y: Math.sin(i / 20) * 5 }))
    await tracer(page, { type: 'courbe', unite: '%', axeX: 'Mois' }, mois, largeur)
    const annees = (await boites(page, 'svg text')).map((b) => b.texte).filter((t) => /^\d{4}$/.test(t))
    expect(annees.length).toBeGreaterThan(2)
    expect(new Set(annees).size).toBe(annees.length)
    await dansLeCadre(page, largeur)
  })

  test(`${largeur} px : une baisse part de zéro vers la gauche`, async ({ page }) => {
    const points = [{ x: 'Boissons alcoolisées et tabac', y: 54.3 }, { x: 'Habillement', y: 6.6 }, { x: 'Santé', y: -5.5 }, { x: 'Information et communication', y: -23.4 }]
    await tracer(page, { type: 'barres', unite: '%', axeX: 'Catégorie' }, points, largeur)
    const plus = await boites(page, '.trace-barres > *')
    const moins = await boites(page, '.trace-barres-moins > *')
    expect([plus.length, moins.length]).toEqual([2, 2])
    const zero = plus[0]!.left
    for (const m of moins) expect(Math.abs(m.right - zero)).toBeLessThan(1.5)
    const textes = await boites(page, 'svg text')
    const etiquette = textes.find((t) => t.texte.startsWith('-23,4'))!
    const nom = textes.find((t) => t.texte.startsWith('Information'))!
    expect(etiquette.left).toBeGreaterThan(zero)
    expect(nom.right).toBeLessThanOrEqual(moins[1]!.left)
    expect(plus[0]!.right - plus[0]!.left).toBeGreaterThan(largeur * 0.2)
    await dansLeCadre(page, largeur)
  })

  test(`${largeur} px : une année de recul descend sous zéro`, async ({ page }) => {
    const points = Array.from({ length: 76 }, (_, i) => ({ x: String(1950 + i), y: i === 70 ? -7.4 : 3 }))
    await tracer(page, { type: 'barres', unite: '%', axeX: 'Année' }, points, largeur)
    const [recul] = await boites(page, '.trace-colonnes-moins > *')
    const [hausse] = await boites(page, '.trace-colonnes > *')
    expect(Math.abs(recul!.top - hausse!.bottom)).toBeLessThan(1.5)
    expect(recul!.bottom).toBeGreaterThan(recul!.top + 20)
    const textes = await boites(page, 'svg text')
    const repere = textes.find((t) => t.texte === '2020')!
    expect(textes.find((t) => t.texte.startsWith('-7,4'))!.bottom).toBeLessThanOrEqual(repere.top + 1)
    await dansLeCadre(page, largeur)
  })

  test(`${largeur} px : deux barres par pays`, async ({ page }) => {
    const points = ['Allemagne', 'États-Unis'].flatMap((x, i) => [{ x, y: 80 - 30 * i, serie: 'Vendu' }, { x, y: 108 - 60 * i, serie: 'Acheté' }])
    await tracer(page, { type: 'barres', unite: 'Md€', axeX: 'Pays' }, points, largeur)
    const barres = await boites(page, '.trace-barres rect, .trace-barres path')
    expect(barres.map((b) => b.fond).sort()).toEqual(['rgb(0, 0, 255)', 'rgb(0, 0, 255)', 'rgb(255, 0, 0)', 'rgb(255, 0, 0)'])
    const hauts = barres.map((b) => Math.round(b.top))
    expect(new Set(hauts).size).toBe(4)
    const noms = (await boites(page, 'svg text')).filter((t) => ['Allemagne', 'États-Unis'].includes(t.texte))
    expect(noms).toHaveLength(2)
    for (const n of noms) expect(n.right).toBeLessThanOrEqual(Math.min(...barres.map((b) => b.left)))
    await dansLeCadre(page, largeur)
  })
}
for (const largeur of [360, 900]) {
  test(`${largeur} px : une barre porte le nom de ce qu’elle montre`, async ({ page }) => {
    const points = [{ x: '1900-1909', y: 490380, serie: 'Filles', nom: 'Marie' }, { x: '1900-1909', y: 174585, serie: 'Garçons', nom: 'Jean' }, { x: 'Depuis 2020', y: 20370, serie: 'Filles', nom: 'Louise' }, { x: 'Depuis 2020', y: 28000, serie: 'Garçons', nom: 'Christophe' }]
    await tracer(page, { type: 'barres', unite: '', axeX: 'Décennie', decimales: 0 }, points, largeur)
    const textes = (await boites(page, 'svg text')).map((t) => t.texte.replace(/\s/g, ' '))
    expect(textes).toContain('Marie, 490 380')
    expect(textes).toContain('Christophe, 28 000')
    const [grande] = await boites(page, '.trace-barres > *')
    // Plus étroit que prévu, l'écran réduit tout le dessin.
    const dessin = Math.min(largeur, page.viewportSize()!.width)
    expect(grande!.right - grande!.left).toBeGreaterThan((dessin - 100 * (dessin / largeur)) * 0.5)
    await dansLeCadre(page, largeur)
  })
}

test('une courbe s’interrompt quand la donnée manque', async ({ page }) => {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: String(2000 + i), y: i > 5 && i < 12 ? null : i > 17 ? null : 100 + i }))
  await tracer(page, { type: 'courbe', unite: '', axeX: 'Année', decimales: 0 }, points, 600)
  const trace = await page.locator('.trace-ligne path').getAttribute('d')
  expect(trace!.match(/M/g)).toHaveLength(2)
  const reperes = (await boites(page, 'svg text')).map((b) => b.texte)
  expect(reperes.filter((t) => /^20\d\d$/.test(t)).every((t) => Number(t) % 5 === 0), reperes.join()).toBe(true)
  expect(reperes).toContain('2020')
})

test('la précision de la source est respectée', async ({ page }) => {
  await tracer(page, { type: 'barres', unite: '%', axeX: 'Département', decimales: 1 }, [{ x: 'Lot', y: 7.4 }], 360)
  await expect(page.getByText('7,4 %', { exact: false }).first()).toBeVisible()
  await expect(page.getByText('7,40')).toHaveCount(0)
})
