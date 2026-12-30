import { expect, test } from 'vitest'
import { lignesCsv } from '../collecte/datagouv.ts'
import { COLONNES_FRICHES, compterFriches, moisDuFichier } from '../collecte/friches.ts'
import { habitantsParDepartement } from '../collecte/organismes.ts'
import { compterCommunes, construireTerritoires, type SourcesTerritoires } from '../collecte/sources/territoires.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { ecolab, europe, extrait, flux, insee, json } from './outils/circuler.ts'

const lireFriches = () => compterFriches(lignesCsv(flux(extrait('friches.csv')), { colonnes: COLONNES_FRICHES, quoi: 'friches', separateur: ';' }))
const sources: SourcesTerritoires = {
  communes: compterCommunes(json('communes.json'), insee('paris.json')),
  permis: europe('permis.json'),
  autorisations: ecolab('autorisations.csv', ['type_logement', 'valeur']),
  habitants: habitantsParDepartement(insee('habitants.json')),
  logements: insee('logements.json'),
  friches: { ...(await lireFriches()), mois: '2026-12' },
  trajets: insee('navettes.json'),
  outremer: europe('outremer.json'),
}
const construire = (autres: Partial<SourcesTerritoires> = {}) => construireTerritoires({ ...sources, ...autres })
const question = (id: string, autres?: Partial<SourcesTerritoires>) => construire(autres).find((q) => q.id === id)!

test('sept questions complètes et trois chiffres clés', () => {
  const questions = construire()
  verifier(questions, ['territoires-communes', 'territoires-permis', 'territoires-construction', 'territoires-secondaires', 'territoires-friches', 'territoires-travail', 'territoires-outre-mer'])
  const chiffres = chiffresCles('territoires', questions)
  expect(chiffres).toHaveLength(3)
  for (const c of chiffres) expect(c.detail).toMatch(/\d{4}/)
})

test('les communes par taille, sans les villages détruits ni les territoires hors département', () => {
  expect(sources.communes).toMatchObject({ annee: '2023', communes: 754, habitants: 4796550 })
  expect(sources.communes.tailles.map((t) => t.communes)).toEqual([370, 142, 93, 102, 41, 6])
  const q = question('territoires-communes')
  expect(q.points.map((p) => p.y)).toEqual([0.8, 0.9, 1.8, 10.2, 16.7, 69.6])
  expect(q.periode).toEqual({ debut: '2023', fin: '2023' })
  expect(lisible(q.retenir)).toContain('67,9 % des communes ont moins de 500 habitants, et 1,7 % de la population y vit')
  expect(lisible(q.retenir)).toContain('Les 6 communes de 50 000 habitants ou plus en réunissent 69,6 %')
  expect(lisible(q.limite!)).toContain('Mayotte, en 2017')
})
test('Mayotte n’est plus à part quand sa population est à jour', () => {
  const liste = json<{ code: string; population?: number; codeDepartement: string }[]>('communes.json').map((c) => (c.codeDepartement === '976' && c.population ? { ...c, population: c.population + 1000 } : c))
  expect(question('territoires-communes', { communes: compterCommunes(liste, insee('paris.json')) }).limite).not.toContain('2017')
})
test('sans l’année des populations, pas de publication', () => {
  const liste = json<{ code: string; population: number; codeDepartement: string }[]>('communes.json').map((c) => (c.code === '75056' ? { ...c, population: 5 } : c))
  expect(() => compterCommunes(liste, insee('paris.json'))).toThrow('année')
})

test('les logements autorisés', () => {
  const q = question('territoires-permis')
  expect(q.points[0]).toEqual({ x: '2005', y: 526_700 })
  expect(q.points.at(-1)).toEqual({ x: '2025', y: 314_700 })
  const phrase = lisible(q.retenir)
  for (const v of ['314 700', '526 700', '2005', '277 700', '2024']) expect(phrase).toContain(v)
  expect(q.limite).toContain('Autorisé ne veut pas dire construit')
})
test('où l’on construit, par habitant', () => {
  const q = question('territoires-construction')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Haute-Savoie', y: 83.4 })
  expect(q.points[1]).toEqual({ x: 'Corse-du-Sud', y: 81.9 })
  expect(q.points.at(-1)).toEqual({ x: 'Nièvre', y: 6.3 })
  expect(q.limite).toContain('maisons groupées')
  expect(() => question('territoires-construction', { autorisations: sources.autorisations.filter((l) => l.code !== '15') })).toThrow('Cantal')
  expect(() => question('territoires-construction', { autorisations: sources.autorisations.filter((l) => l.code !== '15' || l.type_logement === 'Collectif') })).toThrow('Cantal')
})
test('les résidences secondaires, sans Mayotte', () => {
  const q = question('territoires-secondaires')
  expect(q.points[0]).toEqual({ x: 'Hautes-Alpes', y: 45.2 })
  expect(q.points.at(-1)).toEqual({ x: 'Seine-Saint-Denis', y: 1.4 })
  expect(lisible(q.retenir)).toContain('9,7 %')
  expect(q.limite).toContain('Mayotte')
  expect(q.limite).toContain('occasionnels')
})

test('les friches : confirmées, potentielles et reconverties à part', async () => {
  const f = await lireFriches()
  expect(f).toMatchObject({ confirmees: 366, potentielles: 209, reconverties: 28 })
  expect([...f.types.values()].reduce((a, b) => a + b, 0)).toBe(366)
  expect(COLONNES_FRICHES).toEqual(['site_type', 'site_statut'])
  const q = question('territoires-friches')
  expect(q.points).toHaveLength(8)
  expect(q.points[0]).toEqual({ x: 'Habitat', y: 134 })
  // 56 inconnues, 35 autres et 21 de types rares.
  expect(q.points.at(-1)).toEqual({ x: 'Autre ou inconnu', y: 112 })
  expect(q.points.reduce((s, p) => s + p.y!, 0)).toBe(366)
  expect(lisible(q.retenir)).toContain('209')
  expect(q.limite).toContain("L'inventaire dépend de ceux qui le remplissent")
})
test('un statut de friche inconnu arrête la collecte', async () => {
  async function* lignes() { yield { site_type: 'mixte', site_statut: 'friche hantée' } }
  await expect(compterFriches(lignes())).rejects.toThrow('friche hantée')
})
test('le mois du fichier des friches se lit dans son adresse', () => {
  expect(moisDuFichier('https://static.data.gouv.fr/resources/sites/20261216-215113/friches-standard.csv')).toBe('2026-12')
  expect(() => moisDuFichier('https://exemple/friches.csv')).toThrow('friches')
})

test('au travail en voiture', () => {
  const q = question('territoires-travail')
  expect(q.points[0]).toEqual({ x: 'Haute-Saône', y: 86.1 })
  expect(q.points.at(-1)).toEqual({ x: 'Paris', y: 9 })
  expect(q.periode).toEqual({ debut: '2023', fin: '2023' })
  expect(lisible(q.retenir)).toContain('61,1 %')
  expect(q.source.nom).toContain('Insee')
  expect(() => question('territoires-travail', { trajets: sources.trajets.filter((o) => o.dims.GEO !== 'DEP-15') })).toThrow('Cantal')
  expect(q.limite).toContain('Mayotte')
})
test('la population outre-mer', () => {
  const q = question('territoires-outre-mer')
  expect(q.points).toHaveLength(60)
  expect(q.points.filter((p) => p.x === '2014').map((p) => p.y)).toEqual([100, 100, 100, 100, 100])
  expect(Object.fromEntries(q.points.filter((p) => p.x === '2025').map((p) => [p.serie, Math.round(p.y!)]))).toEqual({ Mayotte: 147, Guyane: 118, 'La Réunion': 107, Guadeloupe: 95, Martinique: 94 })
  expect(lisible(q.retenir)).toBe("Entre 2014 et 2025, c'est à Mayotte que la population a le plus augmenté (105 495 habitants de plus) et en Martinique qu'elle a le plus baissé (24 492 de moins).")
  expect(lisible(q.limite!)).toContain('Chiffres de 2024 et 2025 provisoires.')
})
test('sans baisse, la phrase ne parle pas de baisse', () => {
  const outremer = sources.outremer.map((o) => ({ ...o, y: o.dims.time === '2014' ? 1000 : 1000 + Number(o.dims.time) }))
  expect(question('territoires-outre-mer', { outremer }).retenir).not.toContain('baissé')
})
