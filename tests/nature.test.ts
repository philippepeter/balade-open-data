import { expect, test } from 'vitest'
import { adresseGbif, lireFacette } from '../collecte/gbif.ts'
import { construireNature } from '../collecte/sources/nature.ts'
import { lisible, verifier } from './outils/economie.ts'
import { ecolab, europe, json } from './outils/planete.ts'

const [sols, oiseaux] = [europe('sols.json'), europe('oiseaux-ue.json')]
const [terres, forets] = [ecolab('terres.csv', ['secteur_enaf', 'valeur']), ecolab('forets.csv', ['valeur'])]
const facette = (f: string, champ: string) => lireFacette(json(f), champ, f)
const observations = { periode: ['2015', '2025'] as [string, string], total: 35_537_572, mois: facette('gbif-oiseaux.json', 'MONTH'), hirondelle: facette('gbif-hirondelle.json', 'MONTH'), coucou: facette('gbif-coucou.json', 'MONTH'), especes: facette('gbif-especes.json', 'SPECIES_KEY') }
const construire = (s = sols, t = terres, f = forets, o = oiseaux, g = observations) => construireNature(s, t, f, o, g)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('six questions complètes', () => {
  verifier(construire(), ['nature-sols', 'nature-terres', 'nature-foret', 'nature-oiseaux', 'nature-hirondelles', 'nature-especes'])
})
test('les sols, huit types qui couvrent tout le territoire', () => {
  const q = question('nature-sols')
  expect(q.points).toHaveLength(8)
  expect(q.points[0]).toEqual({ x: 'Bois et forêts', y: 33.7 })
  expect(q.periode.fin).toBe('2022')
  expect(lisible(q.retenir)).toContain('5,6 %')
  expect(() => construire(sols.filter((o) => o.dims.landcover !== 'E00'))).toThrow('sols')
})
test('les terres construites, tous usages compris dans la phrase', () => {
  const q = question('nature-terres')
  expect(q.points.slice(0, 2)).toEqual([{ x: '2009', y: 19551, serie: 'Habitat' }, { x: '2009', y: 7032, serie: 'Activité économique' }])
  expect(lisible(q.retenir)).toContain('19 263 hectares')
  expect(lisible(q.retenir)).toContain("38 % de moins qu'en 2009")
  expect(() => construire(sols, terres.filter((l) => l.code !== '33'))).toThrow('Gironde')
})
test('la forêt, sans les départements que l’inventaire ne sépare pas', () => {
  const q = question('nature-foret')
  expect(q.points[0]).toEqual({ x: 'Corse-du-Sud', y: 74 })
  expect(q.points.at(-1)).toEqual({ x: 'Manche', y: 6 })
  expect(q.points).toHaveLength(10)
  expect(q.limite).toContain('Paris')
  expect(() => construire(sols, terres, forets.filter((l) => l.code !== '40'))).toThrow('Landes')
  // Les 23 % de « Paris » sont ceux d'un groupe de départements.
  const paris = forets.map((l) => (l.code === '75' ? { ...l, valeur: '99' } : l))
  expect(question('nature-foret', sols, terres, paris).points[0]!.x).toBe('Corse-du-Sud')
})
test('les oiseaux communs d’Europe', () => {
  const q = question('nature-oiseaux')
  expect(q.points).toHaveLength(105)
  expect(q.points.filter((p) => p.x === '1990').map((p) => p.y)).toEqual([100, 100, 100])
  expect(lisible(q.retenir)).toContain('baissé de 17 % entre 1990 et 2024')
  expect(lisible(q.retenir)).toContain('champs')
  const hausse = oiseaux.map((o) => ({ ...o, y: o.dims.time === '2024' ? 130 : o.y }))
  expect(question('nature-oiseaux', sols, terres, forets, hausse).retenir).toContain('augmenté de')
})
test('le retour des hirondelles, rapporté aux oiseaux notés', () => {
  const q = question('nature-hirondelles')
  expect(q.points).toHaveLength(24)
  expect(q.points.slice(0, 4).map((p) => [p.x, p.y])).toEqual([['Janvier', 0], ['Février', 0.1], ['Mars', 4.9], ['Avril', 17.5]])
  expect(lisible(q.retenir)).toContain("d'avril à septembre")
  expect(lisible(q.retenir)).toContain("d'avril à juin")
  const sansMai = { ...observations, mois: new Map([...observations.mois].filter(([m]) => m !== '5')) }
  expect(() => construire(sols, terres, forets, oiseaux, sansMai)).toThrow('mois')
})
test('les dix oiseaux les plus notés, sous leur nom français', () => {
  const q = question('nature-especes')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Merle noir', y: 1320115 })
  expect(lisible(q.retenir)).toContain('35,5 millions')
  const inconnue = { ...observations, especes: new Map([['42', 9e6], ...observations.especes]) }
  expect(() => construire(sols, terres, forets, oiseaux, inconnue)).toThrow('42')
})
test('seules des observations humaines, sous licence libre', () => {
  const u = new URL(adresseGbif({ classKey: '212' }, 'month', ['2015', '2025']))
  expect(u.searchParams.getAll('license')).toEqual(['CC_BY_4_0', 'CC0_1_0'])
  expect(u.searchParams.get('basisOfRecord')).toBe('HUMAN_OBSERVATION')
  expect(u.searchParams.get('year')).toBe('2015,2025')
  expect(() => lireFacette({ facets: [] }, 'MONTH', 'oiseaux')).toThrow('oiseaux')
})
