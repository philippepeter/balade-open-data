import { expect, test } from 'vitest'
import { construireEntreprises } from '../collecte/sources/entreprises.ts'
import { insee, lisible, series, verifier } from './outils/economie.ts'

const [creations, population, secteurs] = [insee('creations.json'), insee('population.json'), insee('creations-secteurs.json')]
const faillites = series('faillites.xml').get('001656164')!
const questions = construireEntreprises(creations, population, secteurs, faillites)
const q = (id: string) => questions.find((x) => x.id === id)!

test('trois questions valides', () => {
  verifier(questions, ['entreprises-creations', 'entreprises-secteurs', 'entreprises-faillites'])
})
test('les créations sont rapportées à la population de la même année', () => {
  const { points, periode, graphique, retenir } = q('entreprises-creations')
  expect(periode).toEqual({ debut: '2025', fin: '2025' })
  expect(graphique.coupure).toBe(5)
  expect(graphique.mesure).toBe('Créations pour 10 000 habitants')
  expect(points).toHaveLength(10)
  expect(points[0]).toEqual({ x: 'Paris', y: 580 })
  expect(points.at(-1)).toEqual({ x: 'Mayotte', y: 70 })
  expect(lisible(retenir)).toContain('169')
})
test('un département sans population fait échouer la collecte : le classement serait faux', () => {
  expect(() => construireEntreprises(creations, population.filter((o) => o.dims.GEO !== 'DEP-976'), secteurs, faillites)).toThrow('Mayotte')
})
test('une population d’une autre année est refusée', () => {
  const vieille = population.map((o) => ({ ...o, dims: { ...o.dims, TIME_PERIOD: '2024' } }))
  expect(() => construireEntreprises(creations, vieille, secteurs, faillites)).toThrow('2025')
})
test('les secteurs totalisent 100 avec « Autres »', () => {
  const { points } = q('entreprises-secteurs')
  expect(points).toHaveLength(9)
  expect(points.at(-1)!.x).toBe('Autres')
  expect(points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 0)
})
test('seules les années complètes de faillites comptent', () => {
  const { points, retenir } = q('entreprises-faillites')
  expect(points.at(-1)).toEqual({ x: '2025', y: 68540 })
  expect(points.map((p) => p.x)).not.toContain('2026')
  expect(points[0]!.x).toBe('1990')
  expect(lisible(retenir)).toMatch(/^En 2025, 68 540 entreprises ont fait faillite/)
  expect(lisible(retenir)).toContain('27 582 en 2021')
})
test('un nouveau minimum de faillites se lit bien', () => {
  const calme = { ...faillites, points: faillites.points.map((p) => (p.x.startsWith('2025') ? { ...p, y: 10 } : p)) }
  expect(lisible(construireEntreprises(creations, population, secteurs, calme)[2]!.retenir)).toContain("C'est l'année la plus basse depuis 1990")
})
