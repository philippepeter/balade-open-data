import { expect, test } from 'vitest'
import { compterCatastrophes } from '../collecte/catastrophes.ts'
import { fichiersCommunes } from '../collecte/communes.ts'
import { chercher, proposer, raconter, type Commune, type Communes } from '../src/communes.ts'
import { lisible } from './outils/economie.ts'
import { ecolab, extrait, flux } from './outils/planete.ts'

const radon = ecolab('radon.csv', ['classe_potentiel_radon'], 'commune')
const fichiers = fichiersCommunes(await compterCatastrophes(flux(extrait('catnat.csv'))), radon)

test('un fichier par département, avec aussi les communes jamais reconnues', () => {
  expect(Object.keys(fichiers)).toHaveLength(101)
  expect(fichiers['communes/06']!.departement).toBe('Alpes-Maritimes')
  expect(fichiers['communes/06']!.communes['06088']).toMatchObject({ nom: 'Nice' })
  expect(Object.values(fichiers['communes/06']!.communes['06088']!.types).reduce((s, n) => s + n, 0)).toBe(89)
  expect(fichiers['communes/01']!.communes['01010']).toMatchObject({ types: {}, derniere: null })
  expect(() => fichiersCommunes({ communes: new Map(), jusqua: '' }, radon.filter((l) => !String(l.code).startsWith('48')))).toThrow('Lozère')
  expect(() => fichiersCommunes({ communes: new Map(), jusqua: '' }, radon.map((l) => ({ ...l, classe_potentiel_radon: 'Categorie 9' })))).toThrow('Categorie 9')
})
test('Paris, Lyon et Marseille forment chacune une commune', () => {
  expect(Object.values(fichiers['communes/75']!.communes).map((c) => c.nom)).toEqual(['Paris'])
  expect(fichiers['communes/13']!.communes['13055']).toMatchObject({ nom: 'Marseille', radon: 2 })
  expect(fichiers['communes/69']!.communes['69123']).toMatchObject({ nom: 'Lyon', types: {} })
  expect(JSON.stringify(fichiers)).not.toContain('Arrondissement')
})

const commune = (nom: string, reste: Partial<Commune> = {}): Commune => ({ nom, radon: 1, types: {}, derniere: null, ...reste })
const liste = (...noms: string[]): Communes => ({ departement: 'Essai', communes: Object.fromEntries(noms.map((n, i) => [String(i), commune(n)])) })

test.each([
  ['saint etienne', 'Saint-Étienne'], ['ST ETIENNE', 'Saint-Étienne'], ['Saint-Étienne', 'Saint-Étienne'], ['ste-mere-eglise', 'Sainte-Mère-Église'], ['havre', 'Le Havre'], ['le havre', 'Le Havre'],
  ['l’haÿ-les-roses', "L'Haÿ-les-Roses"], ['hay les roses', "L'Haÿ-les-Roses"], ['oeuilly', 'Œuilly'], ['stains', 'Stains'],
])('« %s » trouve %s', (saisie, attendue) => {
  const communes = liste('Saint-Étienne', 'Sainte-Mère-Église', 'Le Havre', "L'Haÿ-les-Roses", 'Œuilly', 'Stains', 'Saint-Étienne-du-Bois')
  expect(communes.communes[chercher(communes, saisie)!]!.nom).toBe(attendue)
})
test('une commune inconnue, puis des noms proches', () => {
  const communes = liste('Bors (Canton de Charente-Sud)', 'Bors (Canton de Tude-et-Lavalette)', 'Bordeaux')
  expect(chercher(communes, 'Bors')).toBeNull()
  expect(chercher(communes, '  ')).toBeNull()
  expect(proposer(communes, 'bors')).toEqual(['Bors (Canton de Charente-Sud)', 'Bors (Canton de Tude-et-Lavalette)'])
  expect(proposer(communes, 'Quimper')).toEqual([])
})

test('jamais reconnue ne veut pas dire sans risque', () => {
  const texte = lisible(raconter(commune('Ici', { radon: 3 })))
  expect(texte).toContain("La commune n'a jamais été reconnue en état de catastrophe naturelle depuis 1982. Cela ne veut pas dire qu'elle est sans risque.")
  expect(texte).toContain('Potentiel radon : fort.')
  expect(texte).toContain('gaz radioactif naturel')
})
test('le compte par type, la tempête de 1999 à part', () => {
  const texte = lisible(raconter(commune('Ici', { types: { Sécheresse: 1, Inondation: 12, 'Tempête de 1999': 1 }, derniere: '2022', radon: null })))
  expect(texte).toBe('La commune a été reconnue 14 fois en état de catastrophe naturelle depuis 1982 : inondation (12 fois), sécheresse (1 fois) et tempête de décembre 1999. Le dernier événement date de 2022. Potentiel radon : non disponible.')
  expect(lisible(raconter(commune('Ici', { types: { 'Tempête de 1999': 1 }, derniere: '1999' })))).toContain('reconnue une seule fois en état de catastrophe naturelle depuis 1982 : tempête de décembre 1999. Potentiel radon : faible.')
})
