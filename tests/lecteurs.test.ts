import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { lireBce, lireBdm, lireEurostat, lireLignes, lireMelodi, MAX_MELODI, serie, texte, valeur } from '../collecte/lecteurs.ts'

const lire = (f: string) => readFileSync(new URL(`./extraits/economie/${f}`, import.meta.url), 'utf8')
const observation = (value: number | null, dims = {}) => ({ dimensions: { TIME_PERIOD: '2025', ...dims }, measures: { OBS_VALUE_NIVEAU: value === null ? {} : { value } } })

test('Melodi rend une valeur par observation', () => {
  const pib = lireMelodi(JSON.parse(lire('pib.json')))
  expect(pib).toHaveLength(77)
  expect(pib.find((o) => o.dims.TIME_PERIOD === '2025')!.y).toBe(38360.05)
})
test('Melodi : une valeur absente reste null', () => {
  expect(lireMelodi({ observations: [observation(null)] })[0]!.y).toBeNull()
})
test('Melodi : le millésime du découpage géographique est retiré', () => {
  expect(lireMelodi({ observations: [observation(1, { GEO: '2026-DEP-01' })] })[0]!.dims.GEO).toBe('DEP-01')
})
test('Melodi refuse une réponse coupée', () => {
  const pleine = { observations: Array.from({ length: MAX_MELODI }, () => observation(1)) }
  expect(() => lireMelodi(pleine)).toThrow('réponse incomplète')
})
test.each([[{}], [{ observations: [] }], [null]])('Melodi refuse une réponse vide : %o', (r) => {
  expect(() => lireMelodi(r)).toThrow('aucune observation')
})

test('BDM range les points par date', () => {
  const { points, titre } = serie(lireBdm(lire('chomage.xml')), '011818543')
  expect(titre).toContain('Taux de chômage au sens du BIT')
  expect(points[0]!.x).toBe('1975-T1')
  expect(points.at(-1)).toEqual({ x: '2026-T3', y: 8.2 })
  expect(points.map((p) => p.x)).toEqual(points.map((p) => p.x).sort())
})
test('BDM donne la zone de chaque série', () => {
  const zones = [...lireBdm(lire('chomage-departements.xml')).values()].map((s) => s.zone)
  expect(zones).toContain('D45')
  expect(zones.filter((z) => z.startsWith('D'))).toHaveLength(100)
})
test('BDM refuse une série arrêtée ou absente', () => {
  const series = lireBdm(lire('chomage-arrete.xml'))
  expect([...series.keys()]).toEqual(['011818543'])
  expect(() => serie(series, '001688526')).toThrow('série 001688526 arrêtée ou absente')
})

test("Eurostat retrouve les dimensions d'un index", () => {
  const solde = lireEurostat(JSON.parse(lire('commerce-solde.json')))
  const export2025 = solde.find((o) => o.dims.time === '2025' && o.dims.flow === '2')!
  expect(export2025.y! / 1e9).toBeCloseTo(608.8, 1)
})
test('Eurostat : une case vide reste null', () => {
  const depenses = lireEurostat(JSON.parse(lire('depenses.json')))
  expect(depenses.filter((o) => o.dims.time === '2025').every((o) => o.y === null)).toBe(true)
  expect(depenses).toHaveLength(40)
})
test('Eurostat refuse une réponse vide', () => {
  expect(() => lireEurostat({ error: [{ label: 'EXTRACTION_TOO_BIG' }] })).toThrow('EXTRACTION_TOO_BIG')
  expect(() => lireEurostat({ id: ['time'], size: [0], dimension: { time: { category: { index: {} } } }, value: {} })).toThrow('aucune observation')
})

test('la BCE donne un point par mois', () => {
  const taux = lireBce(lire('taux-logement.csv'))
  expect(taux[0]).toEqual({ x: '2000-01', y: 5.55 })
  expect(taux.at(-1)).toEqual({ x: '2026-10', y: 3.23 })
})
test('la BCE refuse une réponse vide', () => {
  expect(() => lireBce('KEY,TIME_PERIOD,OBS_VALUE\n')).toThrow('aucune observation')
})

const THESES = JSON.parse(readFileSync(new URL('./extraits/vivre/theses.json', import.meta.url), 'utf8')) as Record<string, unknown>[]
test("lit les lignes d'un portail de ministère", () => {
  const lignes = lireLignes(THESES, ['annee_soutenance', 'domaine_scientifique', 'total'], 'thèses').filter((l) => texte(l, 'annee_soutenance') === '2025')
  expect(lignes).toHaveLength(10)
  expect(valeur(lignes.find((l) => l.domaine_scientifique === 'Biologie, médecine et santé')!, 'total')).toBe(2898)
})
test("une colonne renommée est nommée dans l'erreur", () => {
  expect(() => lireLignes(THESES, ['total', 'nombre_soutenances'], 'thèses')).toThrow('thèses : colonne nombre_soutenances absente')
})
test.each([[[]], [null], [{ message: 'erreur' }]])('un portail qui ne rend rien est refusé : %o', (r) => {
  expect(() => lireLignes(r, [], 'thèses')).toThrow('thèses : aucune observation')
})
test.each([['<5', null], ['NA', null], ['nd', null], [null, null], ['', null], ['43.4', 43.4], [12, 12], ['7', 7]])('la case %o vaut %o', (case_, y) => {
  expect(valeur({ a: case_ }, 'a')).toBe(y)
})
test('une case de texte vide est refusée', () => {
  expect(texte({ a: 2025 }, 'a')).toBe('2025')
  expect(() => texte({ a: null }, 'a')).toThrow('case a vide')
})

test('une case illisible arrête la collecte, une case masquée est vide', () => {
  for (const masque of ['<5', 'NA', 'nd', '', null]) expect(valeur({ n: masque }, 'n')).toBeNull()
  expect(valeur({ n: '19.8' }, 'n')).toBe(19.8)
  for (const v of ['37 029', '37,5', 'abc']) expect(() => valeur({ n: v }, 'n')).toThrow('case n illisible')
})
