import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { lireBce, lireBdm, lireEurostat, lireMelodi, MAX_MELODI, serie } from '../collecte/lecteurs.ts'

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
