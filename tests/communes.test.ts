import { expect, test } from 'vitest'
import { compterCatastrophes } from '../collecte/catastrophes.ts'
import { fichiersCommunes } from '../collecte/communes.ts'
import { chercher, estArrondissement, proposer, raconter, type Commune, type Communes } from '../src/communes.ts'
import { lisible } from './outils/economie.ts'
import { ecolab, extrait, flux } from './outils/planete.ts'

const radon = ecolab('radon.csv', ['classe_potentiel_radon'], 'commune')
const fichiers = fichiersCommunes(await compterCatastrophes(flux(extrait('catnat.csv'))), radon)

test('un fichier par département, avec aussi les communes jamais reconnues', () => {
  expect(Object.keys(fichiers)).toHaveLength(101)
  expect(fichiers['communes/06']!.departement).toBe('Alpes-Maritimes')
  expect(fichiers['communes/06']!.communes['06088']).toMatchObject({ nom: 'Nice' })
  // 89 lignes pour Nice, mais 69 événements.
  expect(fichiers['communes/06']!.communes['06088']).toMatchObject({ evenements: 69 })
  expect(fichiers['communes/06']!.jusqua).toMatch(/^\d{4}-\d{2}$/)
  expect(fichiers['communes/01']!.communes['01010']).toMatchObject({ types: {}, derniere: null })
  expect(() => fichiersCommunes({ communes: new Map(), jusqua: '' }, radon.filter((l) => !String(l.code).startsWith('48')))).toThrow('Lozère')
  expect(() => fichiersCommunes({ communes: new Map(), jusqua: '' }, radon.map((l) => ({ ...l, classe_potentiel_radon: 'Categorie 9' })))).toThrow('Categorie 9')
})
test('Paris, Lyon et Marseille forment chacune une commune', () => {
  expect(Object.values(fichiers['communes/75']!.communes).map((c) => c.nom)).toEqual(['Paris'])
  expect(fichiers['communes/13']!.communes['13055']).toMatchObject({ nom: 'Marseille', radon: 2, radonInegal: true })
  expect(fichiers['communes/69']!.communes['69123']).toMatchObject({ nom: 'Lyon', radon: 3, radonInegal: true, types: {} })
  expect(fichiers['communes/75']!.communes['75056']).not.toHaveProperty('radonInegal')
  expect(JSON.stringify(fichiers)).not.toContain('Arrondissement')
})

const commune = (nom: string, reste: Partial<Commune> = {}): Commune => ({ nom, radon: 1, types: {}, evenements: 0, derniere: null, ...reste })
const liste = (...noms: string[]): Communes => ({ departement: 'Essai', jusqua: '2025-07', communes: Object.fromEntries(noms.map((n, i) => [String(i), commune(n)])) })

test.each([
  ['saint etienne', 'Saint-Étienne'], ['ST ETIENNE', 'Saint-Étienne'], ['St. Étienne', 'Saint-Étienne'], ['Saint-Étienne', 'Saint-Étienne'], ['ste-mere-eglise', 'Sainte-Mère-Église'], ['havre', 'Le Havre'], ['le havre', 'Le Havre'],
  ['l’haÿ-les-roses', "L'Haÿ-les-Roses"], ['hay les roses', "L'Haÿ-les-Roses"], ['oeuilly', 'Œuilly'], ['stains', 'Stains'],
])('« %s » trouve %s', (saisie, attendue) => {
  const communes = liste('Saint-Étienne', 'Sainte-Mère-Église', 'Le Havre', "L'Haÿ-les-Roses", 'Œuilly', 'Stains', 'Saint-Étienne-du-Bois')
  expect(communes.communes[chercher(communes, saisie)!]!.nom).toBe(attendue)
})
test.each(['Paris 15e', 'paris 15', 'Paris 15ème', 'Paris 1er arrondissement', 'PARIS 15e Arrondissement'])('« %s » mène à la ville entière', (saisie) => {
  const communes = liste('Paris')
  expect(communes.communes[chercher(communes, saisie)!]!.nom).toBe('Paris')
  expect(estArrondissement(saisie)).toBe(true)
})
test('un numéro ne vaut que pour les villes à arrondissements', () => {
  expect(chercher(liste('Bordeaux'), 'Bordeaux 2')).toBeNull()
  expect(estArrondissement('Paris')).toBe(false)
  expect(estArrondissement('Lyons-la-Forêt')).toBe(false)
})
test('une commune inconnue, puis des noms proches', () => {
  const communes = liste('Bors (Canton de Charente-Sud)', 'Bors (Canton de Tude-et-Lavalette)', 'Bordeaux')
  expect(chercher(communes, 'Bors')).toBeNull()
  expect(chercher(communes, '  ')).toBeNull()
  expect(proposer(communes, 'bors')).toEqual(['Bors (Canton de Charente-Sud)', 'Bors (Canton de Tude-et-Lavalette)'])
  expect(proposer(communes, 'Quimper')).toEqual([])
})

const dire = (c: Partial<Commune>) => lisible(raconter(commune('Ici', c), '2025-07'))
test('jamais reconnue ne veut pas dire sans risque, et la fin du fichier est dite', () => {
  const texte = dire({ radon: 3 })
  expect(texte).toContain("La commune n'a jamais été reconnue en état de catastrophe naturelle entre 1982 et juillet 2025. Cela ne veut pas dire qu'elle est sans risque.")
  expect(texte).toContain('Potentiel radon : fort.')
  expect(texte).toContain('gaz radioactif naturel')
})
test('les événements, puis leurs causes', () => {
  expect(dire({ types: { Sécheresse: 1, Inondation: 12, 'Mouvement de terrain': 2, 'Tempête de 1999': 1 }, evenements: 14, derniere: '2022', radon: null })).toBe(
    'La commune a été reconnue 14 fois en état de catastrophe naturelle entre 1982 et juillet 2025. Causes : inondation (12 fois), mouvement de terrain (2 fois), sécheresse (1 fois) et tempête de décembre 1999. Un même événement peut avoir plusieurs causes. Le dernier événement date de 2022. Potentiel radon : non disponible.')
  const seule = dire({ types: { 'Tempête de 1982': 1 }, evenements: 1, derniere: '1982' })
  expect(seule).toContain('reconnue une seule fois en état de catastrophe naturelle entre 1982 et juillet 2025. Cause : tempête de novembre 1982. Potentiel radon : faible.')
  expect(dire({ types: { Inondation: 1, 'Mouvement de terrain': 1 }, evenements: 1, derniere: '2003' })).toContain('une seule fois en état de catastrophe naturelle entre 1982 et juillet 2025. Causes : inondation et mouvement de terrain. Le dernier événement date de 2003.')
})
test('le radon, expliqué et nuancé dans une ville en arrondissements', () => {
  expect(dire({ radon: 1 })).toContain('même là où le potentiel est faible')
  expect(dire({ radon: 3, radonInegal: true })).toContain("Potentiel radon : jusqu'à fort, selon l'arrondissement.")
})
