import { expect, test } from 'vitest'
import { construirePrix } from '../collecte/sources/prix.ts'
import { insee, lisible, verifier } from './outils/economie.ts'

const [indices, coefficients, inflation] = [insee('prix-annuels.json'), insee('coefficients.json'), insee('inflation.json')]
const questions = construirePrix(indices, coefficients, inflation)
const q = (id: string) => questions.find((x) => x.id === id)!

test('trois questions valides', () => {
  verifier(questions, ['prix-hausses', 'prix-cent-euros', 'prix-inflation'])
})
test('les hausses se mesurent sur dix ans, France entière', () => {
  const { points, periode, retenir } = q('prix-hausses')
  expect(periode).toEqual({ debut: '2015', fin: '2025' })
  expect(points).toHaveLength(13)
  expect(points[0]).toEqual({ x: 'Alcool et tabac', y: 54.3 })
  expect(points.at(-1)).toEqual({ x: 'Téléphone et informatique', y: -23.4 })
  expect(lisible(retenir)).toContain('20,9 % en moyenne')
  expect(lisible(retenir)).toMatch(/54,3 %.*23,4 % de moins/)
})
test('la phrase tient quand rien ne baisse', () => {
  const sansBaisse = indices.filter((o) => !['06', '08'].includes(o.dims.COICOP_2018!))
  const { retenir } = construirePrix(sansBaisse, coefficients, inflation)[0]!
  expect(retenir).not.toContain('de moins')
  expect(lisible(retenir)).toContain('vêtements et chaussures (+6,6 %)')
})
test('100 € de 2005 valent 138 € de 2025', () => {
  const { points, retenir } = q('prix-cent-euros')
  expect(points).toHaveLength(21)
  expect(points[0]!.x).toBe('2005')
  expect(points[0]!.y).toBeCloseTo(137.67, 2)
  expect(points.at(-1)!.y).toBe(100)
  expect(lisible(retenir)).toBe('Il faut 138 € en 2025 pour acheter ce que 100 € achetaient en 2005.')
})
test('l’inflation cite le dernier mois et le record', () => {
  const { points, retenir } = q('prix-inflation')
  expect(points.at(-1)).toEqual({ x: '2026-11', y: 2.8 })
  expect(new Set(points.map((p) => p.x)).size).toBe(points.length)
  expect(lisible(retenir)).toContain('En novembre 2026, les prix ont augmenté de 2,8 % en un an')
  expect(lisible(retenir)).toContain('6,3 % en février 2023')
})
test('une baisse des prix se lit comme une baisse', () => {
  const baisse = inflation.map((o) => (o.dims.TIME_PERIOD === '2026-11' ? { ...o, y: -0.4 } : o))
  expect(lisible(construirePrix(indices, coefficients, baisse)[2]!.retenir)).toContain('ont baissé de 0,4 %')
})
