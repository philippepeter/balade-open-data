import { expect, test } from 'vitest'
import { construireEpargne } from '../collecte/sources/epargne.ts'
import { lireInflation } from '../collecte/sources/prix.ts'
import { banque, insee, lisible, verifier } from './outils/economie.ts'

const [logement, livrets, taux] = [banque('taux-logement.csv'), banque('taux-livrets.csv'), insee('taux-epargne.json')]
const inflation = lireInflation(insee('inflation.json'))
const questions = construireEpargne(logement, livrets, inflation, taux)
const q = (id: string) => questions.find((x) => x.id === id)!

test('trois questions valides', () => {
  verifier(questions, ['epargne-taux-logement', 'epargne-menages', 'epargne-livrets'])
})
test('le taux du logement cite le dernier mois et le plus bas', () => {
  const { points, retenir } = q('epargne-taux-logement')
  expect(points.at(-1)).toEqual({ x: '2026-10', y: 3.23 })
  expect(lisible(retenir)).toContain('En octobre 2026, le taux moyen est de 3,23 %')
  expect(lisible(retenir)).toContain('1,11 % en décembre 2021')
})
test('l’épargne se lit sur 100 € de revenu', () => {
  const { points, retenir } = q('epargne-menages')
  expect(points.at(-1)).toEqual({ x: '2025', y: 17.9 })
  expect(lisible(retenir)).toMatch(/^En 2025, sur 100 € de revenu, les ménages ont mis 17,9 € de côté/)
  expect(lisible(retenir)).toContain('20,4 € en 2020')
})
test('livrets et prix sont comparés sur leurs mois communs', () => {
  const { points, retenir } = q('epargne-livrets')
  const mois = (s: string) => points.filter((p) => p.serie === s).map((p) => p.x)
  expect(mois('Livrets')).toEqual(mois('Hausse des prix'))
  expect(mois('Livrets').at(-1)).toBe('2026-10')
  expect(retenir).toContain('moins que la hausse des prix')
  expect(retenir).toMatch(/\d+ des 120 derniers mois/)
})
test('des livrets qui rapportent plus que l’inflation se lisent dans l’autre sens', () => {
  const calme = inflation.map((p) => ({ ...p, y: 0.1 }))
  const { retenir } = construireEpargne(logement, livrets, calme, taux)[2]!
  expect(retenir).toContain('plus que la hausse des prix')
  expect(retenir).toContain('aucun des 120 derniers mois')
})
