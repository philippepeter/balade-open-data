import { expect, test } from 'vitest'
import { construireEducation } from '../collecte/sources/education.ts'
import { lisible, verifier } from './outils/economie.ts'
import { lignes } from './outils/vivre.ts'

const [bac, generation, colleges] = [lignes('bac.json'), lignes('generation.json'), lignes('colleges.json')]
const construire = (b = bac, g = generation, c = colleges) => construireEducation(b, g, c)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('quatre questions complètes', () => {
  verifier(construire(), ['education-bac', 'education-generation', 'education-milieu', 'education-public-prive'])
})
test('la réussite au bac, année par année', () => {
  const q = question('education-bac')
  expect(q.points).toHaveLength(29)
  expect(q.points[0]).toEqual({ x: '1997', y: 77.3 })
  expect(q.points.at(-1)).toEqual({ x: '2025', y: 91.6 })
  expect(lisible(q.retenir)).toContain('95,0 % en 2020')
  expect(q.limite).toContain('2020')
})
test('une génération : un seul périmètre par année, le plus large', () => {
  const q = question('education-generation')
  expect(q.points).toHaveLength(56)
  expect(new Set(q.points.map((p) => p.x)).size).toBe(56)
  expect(q.points.find((p) => p.x === '2005')!.y).toBe(generation.find((l) => l.annee === '2005' && l.perimetre_geo === 'France hors Mayotte')!.pourcentage_de_bacheliers_dans_une_generation)
  expect(lisible(q.retenir)).toContain('80,1 %')
  expect(q.limite).toContain('Chiffres de 2024 et 2025 provisoires')
  expect(q.limite).toContain('2001')
})
test('le bac obtenu selon le milieu', () => {
  const q = question('education-milieu')
  expect(q.points[0]).toEqual({ x: 'Cadres, professions intellectuelles', y: 77.6 })
  expect(q.points.find((p) => p.x === 'Ouvriers')).toEqual({ x: 'Ouvriers', y: 38.5 })
  expect(q.points).toHaveLength(8)
  expect(lisible(q.retenir)).toMatch(/77,6 %.*38,5 %/)
  expect(q.limite).toContain('pas sa cause')
  expect(() => construire(bac.filter((l) => l.origine_sociale !== 'Ouvriers'))).toThrow('Ouvriers')
})
test('collèges publics et privés', () => {
  const q = question('education-public-prive')
  expect(q.points).toHaveLength(24)
  expect(q.points.slice(-2)).toEqual([{ x: '2025', y: 43.4, serie: 'Privé' }, { x: '2025', y: 20.3, serie: 'Public' }])
  expect(lisible(q.retenir)).toContain('43,4 %')
})
test('le sens de l’évolution suit les chiffres', () => {
  const changer = (v: string) => colleges.map((l) => (l.annee === '2025' ? { ...l, p_tfav_pr: v } : l))
  expect(question('education-public-prive', bac, generation, changer('60')).retenir).toContain("s'est creusé")
  expect(question('education-public-prive', bac, generation, changer('25')).retenir).toContain("s'est réduit")
})
