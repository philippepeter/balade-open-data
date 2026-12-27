import { readdirSync, statSync } from 'node:fs'
import { expect, test } from 'vitest'
import { regrouperSorties, type Territoire } from '../collecte/equipements.ts'
import { raconterSorties, type CommuneSorties, type CommunesSorties } from '../src/sorties.ts'
import { lisible } from './outils/economie.ts'

const territoire: Territoire = {
  communes: [
    { code: '48095', nom: 'Mende', codeDepartement: '48' }, { code: '48001', nom: 'Albaret-le-Comtal', codeDepartement: '48' },
    { code: '75056', nom: 'Paris', codeDepartement: '75' }, { code: '13055', nom: 'Marseille', codeDepartement: '13' }, { code: '69123', nom: 'Lyon', codeDepartement: '69' },
    { code: '02153', nom: 'Cessières-Suzy', codeDepartement: '02' },
  ],
  anciennes: [{ code: '02733', chefLieu: '02153' }],
}
const equipements = { annee: '2025', communes: new Map([['48095', new Map([['F303', 1], ['F307', 2], ['F101', 1], ['F113', 4], ['F203', 3]])], ['75056', new Map([['F303', 80]])]]) }
const regrouper = (monuments: [string, number][], e = equipements) => regrouperSorties(e, new Map(monuments), territoire)
const raconter = (commune: Partial<CommuneSorties>) => lisible(raconterSorties({ nom: 'Mende', lieux: {}, ...commune }, { annee: '2025' }))

test('un fichier par département, toutes les communes dedans', () => {
  const documents = regrouper([['48095', 5]])
  expect(Object.keys(documents).sort()).toEqual(['sorties/02', 'sorties/13', 'sorties/48', 'sorties/69', 'sorties/75'])
  const lozere: CommunesSorties = documents['sorties/48']!
  expect(lozere).toMatchObject({ departement: 'Lozère', annee: '2025' })
  expect(lozere.communes['48095']).toEqual({ nom: 'Mende', lieux: { F303: 1, F307: 2, F101: 1, F113: 4, F203: 3 }, monuments: 5 })
  expect(lozere.communes['48001']).toEqual({ nom: 'Albaret-le-Comtal', lieux: {} })
})
test('Paris, Lyon et Marseille additionnent leurs arrondissements', () => {
  const d = regrouper([['75101', 2], ['75120', 3], ['75056', 1], ['13201', 4], ['69381', 5], ['69389', 6]])
  expect(d['sorties/75']!.communes['75056']!.monuments).toBe(6)
  expect(d['sorties/13']!.communes['13055']!.monuments).toBe(4)
  expect(d['sorties/69']!.communes['69123']!.monuments).toBe(11)
})
test('une commune fusionnée donne ses monuments et ses équipements à la nouvelle', () => {
  const d = regrouper([['02733', 2], ['02153', 1]], { annee: '2025', communes: new Map([['02733', new Map([['F307', 1]])], ['02153', new Map([['F307', 1]])]]) })
  expect(d['sorties/02']!.communes['02153']).toEqual({ nom: 'Cessières-Suzy', lieux: { F307: 2 }, monuments: 3 })
})
test('quelques codes inconnus passent, beaucoup arrêtent la collecte', () => {
  expect(regrouper([['48095', 400], ['48999', 2]])['sorties/48']!.communes['48095']!.monuments).toBe(400)
  expect(() => regrouper([['48095', 5], ['48999', 5]])).toThrow(/48999/)
})
test('la phrase : les lieux, puis le sport, puis les monuments', () => {
  expect(raconter({ lieux: { F303: 1, F307: 2, F101: 1, F113: 4, F203: 3 }, monuments: 5 }))
    .toBe('En 2025, l\'Insee recense dans cette commune 1 cinéma, 2 bibliothèques, 1 piscine et 7 terrains, salles ou parcours de sport. 5 monuments historiques y sont protégés.')
  expect(raconter({ lieux: { F113: 1 }, monuments: 1 })).toBe("En 2025, l'Insee recense dans cette commune 1 terrain, salle ou parcours de sport. 1 monument historique y est protégé.")
})
test('six lieux au plus, et la phrase le dit', () => {
  const texte = raconter({ lieux: { F303: 1, F315: 1, F312: 1, F305: 1, F307: 1, F101: 1, F110: 1, F108: 1 } })
  expect(texte).toMatch(/notamment/)
  expect(texte).not.toMatch(/golf/)
  expect(texte.match(/\b1 /g)).toHaveLength(6)
})
test('sans équipement ni monument : on ne dit que ce qu’on sait', () => {
  expect(raconter({})).toBe("En 2025, l'Insee ne recense aucun équipement de sport, de loisirs ou de culture dans cette commune.")
  expect(raconter({ monuments: 2 })).toMatch(/aucun équipement.* 2 monuments historiques y sont protégés/)
})
test('les fichiers publiés restent légers et complets', () => {
  const dossier = new URL('../data/documents/sorties/', import.meta.url)
  const fichiers = readdirSync(dossier)
  expect(fichiers).toHaveLength(101)
  for (const f of fichiers) expect(statSync(new URL(f, dossier)).size, f).toBeLessThan(200_000)
})
