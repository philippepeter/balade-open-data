import { expect, test } from 'vitest'
import { construireEmploi } from '../collecte/sources/emploi.ts'
import { insee, lisible, series, verifier } from './outils/economie.ts'

const chomage = series('chomage.xml').get('011818543')!
const zones = [...series('chomage-departements.xml').values()]
const [prive, publique, coefficients] = [insee('salaires-prive.json'), insee('salaires-public.json'), insee('coefficients.json')]
const questions = construireEmploi(chomage, zones, prive, publique, coefficients)
const q = (id: string) => questions.find((x) => x.id === id)!

test('quatre questions valides', () => {
  verifier(questions, ['emploi-chomage', 'emploi-departements', 'emploi-salaires', 'emploi-femmes-hommes'])
})
test('le chômage est comparé au même trimestre un an avant', () => {
  const { points, retenir } = q('emploi-chomage')
  expect(points.at(-1)).toEqual({ x: '2026-T3', y: 8.2 })
  const avant = points.find((p) => p.x === '2025-T3')!.y!
  expect(lisible(retenir)).toContain('Au 3e trimestre 2026, 8,2 % des actifs')
  expect(lisible(retenir)).toContain(`${String(avant).replace('.', ',')} % un an plus tôt`)
})
test('seuls les départements sont classés', () => {
  const { points, graphique, retenir } = q('emploi-departements')
  expect(points).toHaveLength(10)
  expect(graphique.coupure).toBe(5)
  expect(points.map((p) => p.x)).not.toContain('Île-de-France')
  expect(points[0]!.y).toBeGreaterThan(points.at(-1)!.y!)
  expect(retenir).toContain(points[0]!.x)
  expect(retenir).toContain(points.at(-1)!.x)
})
test('trop de départements absents : la collecte échoue', () => {
  expect(() => construireEmploi(chomage, zones.slice(0, 60), prive, publique, coefficients)).toThrow('départements')
})
test('les salaires sont ceux de l’année citée, en euros de cette année', () => {
  const { points, limite, periode } = q('emploi-salaires')
  const y = (x: string) => points.find((p) => p.x === x)!.y!
  const c = (annee: string) => coefficients.find((o) => o.dims.TIME_PERIOD === annee)!.y!
  expect(periode).toEqual({ debut: '2024', fin: '2024' })
  expect(y('Public, État')).toBe(3018)
  expect(y('Secteur privé')).toBe(Math.round((2755 * c('2024')) / c('2025')))
  expect(limite).toContain('euros de 2024')
})
test('Mayotte n’est dite absente que si elle l’est', () => {
  const modele = zones.find((z) => z.zone === 'D75')!
  const { limite } = construireEmploi(chomage, [...zones, { ...modele, id: 'x', zone: 'D976' }], prive, publique, coefficients)[1]!
  expect(q('emploi-departements').limite).toContain('Mayotte')
  expect(limite).not.toContain('Mayotte')
})
test('une série nationale en avance ne bloque pas les départements', () => {
  const avance = zones.map((z) => (z.zone.startsWith('D') ? z : { ...z, points: [{ x: '2026-T4', y: 8 }] }))
  expect(construireEmploi(chomage, avance, prive, publique, coefficients)[1]!.periode.fin).toBe('2026-T3')
})
test('un seul département manquant fait échouer la collecte, en le nommant', () => {
  expect(() => construireEmploi(chomage, zones.filter((z) => z.zone !== 'D75'), prive, publique, coefficients)).toThrow('Paris')
})
test('l’écart entre femmes et hommes est calculé aux deux bouts', () => {
  const { points, retenir } = q('emploi-femmes-hommes')
  expect(points).toHaveLength(60)
  expect(new Set(points.map((p) => p.serie))).toEqual(new Set(['Femmes', 'Hommes']))
  expect(lisible(retenir)).toMatch(/2025.*12,8 % de moins.*1996.*22,3 %/)
})
