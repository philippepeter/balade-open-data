import { expect, test } from 'vitest'
import { construireCroissance } from '../collecte/sources/croissance.ts'
import { insee, lisible, verifier } from './outils/economie.ts'

const [pib, variations, secteurs] = [insee('pib.json'), insee('variations.json'), insee('secteurs.json')]
const questions = construireCroissance(pib, variations, secteurs)
const q = (id: string) => questions.find((x) => x.id === id)!

test('trois questions valides', () => {
  verifier(questions, ['croissance-richesse', 'croissance-annees', 'croissance-secteurs'])
})
test('la richesse par habitant est comparée à la première année', () => {
  expect(q('croissance-richesse').points.at(-1)).toEqual({ x: '2025', y: 38360 })
  expect(lisible(q('croissance-richesse').retenir)).toMatch(/^En 2025, la France a produit 38 360 € par habitant, 5,7 fois plus qu'en 1949/)
})
test('l’année des prix vient de la source', () => {
  const autre = pib.map((o) => ({ ...o, dims: { ...o.dims, REF_YEAR_PRICE: '2025' } }))
  expect(q('croissance-richesse').limite).toContain('en euros de 2020')
  expect(construireCroissance(autre, variations, secteurs)[0]!.limite).toContain('en euros de 2025')
})
test('toutes les années de recul sont citées, avec la pire', () => {
  const { retenir } = q('croissance-annees')
  expect(lisible(retenir)).toContain('4 reculs : en 1975, 1993, 2009 et 2020')
  expect(lisible(retenir)).toContain('-7,4 % en 2020')
})
test('la phrase tient sans aucun recul', () => {
  const hausses = variations.filter((o) => o.y! > 0)
  const { retenir } = construireCroissance(pib, hausses, secteurs)[1]!
  expect(retenir).toContain("n'a jamais reculé")
})
test('les secteurs couvrent toute l’activité', () => {
  const { points, retenir } = q('croissance-secteurs')
  expect(points).toHaveLength(18)
  expect(points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 0)
  expect(points.map((p) => p.y)).toEqual(points.map((p) => p.y).sort((a, b) => b! - a!))
  expect(points[0]!.x).toBe('Immobilier')
  expect(retenir).toContain(points[1]!.x.toLowerCase())
})
test('un secteur absent fait échouer la collecte', () => {
  expect(() => construireCroissance(pib, variations, secteurs.filter((o) => o.dims.ACTIVITY !== 'C'))).toThrow('secteurs')
})
