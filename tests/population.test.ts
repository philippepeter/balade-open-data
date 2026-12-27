import { expect, test } from 'vitest'
import type { Observation } from '../collecte/lecteurs.ts'
import { lireEcritures, rangerPrenoms } from '../collecte/prenoms.ts'
import { construirePopulation } from '../collecte/sources/population.ts'
import { lisible, verifier } from './outils/economie.ts'
import { insee, json } from './outils/vivre.ts'

const prenoms = rangerPrenoms(insee('prenoms.json'), lireEcritures(json('prenoms-ecriture.json')))
const [naissances, deces, evolutions, meres] = [insee('naissances.json'), insee('deces.json'), insee('evolutions.json'), insee('meres.json')]
const construire = (n = naissances, d = deces, e = evolutions, m = meres) => construirePopulation(prenoms, n, d, e, m)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!
const changer = (o: Observation[], y: (o: Observation) => number) => o.map((x) => ({ ...x, y: y(x) }))
const annee = (o: Observation) => Number(o.dims.TIME_PERIOD)

test('quatre questions complètes', () => {
  verifier(construire(), ['population-prenoms', 'population-naissances', 'population-departements', 'population-meres'])
})

test('un prénom de fille et un de garçon par décennie', () => {
  const q = question('population-prenoms')
  expect(q.points).toHaveLength(26)
  expect(q.points.slice(0, 2)).toEqual([
    { x: 'Années 1900', y: 490380, serie: 'Filles', nom: 'Marie' },
    { x: 'Années 1900', y: 174585, serie: 'Garçons', nom: 'Jean' },
  ])
  expect(q.points.slice(-2).map((p) => [p.x, p.nom])).toEqual([['Depuis 2020', 'Louise'], ['Depuis 2020', 'Gabriel']])
  expect(q.points.map((p) => p.nom)).toContain('Léa')
  expect(lisible(q.retenir)).toContain('Marie')
  // Le fichier est incomplet avant 1946 : le nombre des années 1900 n'est pas cité comme un total.
  expect(lisible(q.retenir)).not.toContain('490 380')
  expect(q.limite).toContain('1946')
  expect(lisible(q.retenir)).toContain('Louise et Gabriel')
})

test('les décès dépassent les naissances', () => {
  const q = question('population-naissances')
  expect(q.points).toHaveLength(138)
  expect(q.points.slice(-2).map((p) => p.y).sort()).toEqual([643905, 647818])
  expect(lisible(q.retenir)).toContain('3 913 décès de plus que de naissances')
  expect(q.limite).not.toContain('provisoire')
  const provisoire = deces.map((o) => (annee(o) === 2025 ? { ...o, dims: { ...o.dims, OBS_STATUS_FR: 'PROV' } } : o))
  expect(question('population-naissances', naissances, provisoire).limite).toContain('Chiffres de 2025 provisoires.')
  expect(q.retenir).toContain("C'est la première fois depuis le début de la série, en 1957.")
})
test('la phrase des naissances suit les chiffres', () => {
  const toujours = question('population-naissances', naissances, changer(deces, () => 500_000)).retenir
  expect(lisible(toujours)).toContain('143 905 naissances de plus que de décès')
  expect(toujours).toContain("C'est le cas chaque année depuis 1957.")
  expect(question('population-naissances', naissances, changer(deces, (o) => (annee(o) >= 2020 ? 900_000 : 100_000))).retenir).toContain("C'est le cas depuis 2020.")
  expect(question('population-naissances', naissances, changer(deces, (o) => ([1990, 2025].includes(annee(o)) ? 900_000 : 100_000))).retenir).toContain("Cela n'était pas arrivé depuis 1990.")
})
test('naissances et décès sans les mêmes années : refusé', () => {
  expect(() => construire(naissances, deces.filter((o) => annee(o) !== 2025))).toThrow('naissances et décès')
})

test('où la population augmente', () => {
  const q = question('population-departements')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Mayotte', y: 2.9 })
  expect(q.points.at(-1)).toEqual({ x: 'Paris', y: -0.9 })
  expect(q.periode).toEqual({ debut: '2023', fin: '2026' })
  expect(lisible(q.retenir)).toMatch(/De 2023 à 2026, la population a augmenté dans 57 départements, baissé dans 31 et stagné dans 13\./)
  expect(question('population-departements', naissances, deces, changer(evolutions, () => 1)).retenir).not.toContain('baissé')
})
test('un département absent est refusé', () => {
  expect(() => construire(naissances, deces, evolutions.filter((o) => o.dims.GEO !== 'DEP-23'))).toThrow('Creuse')
})

test('l’âge des mères', () => {
  const q = question('population-meres')
  expect(q.points[0]).toEqual({ x: '1901', y: 29.4 })
  expect(q.points.at(-1)).toEqual({ x: '2025', y: 31.3 })
  expect(lisible(q.retenir)).toContain('26,5 ans en 1977')
  expect(q.limite).toContain('Chiffres de 2023, 2024 et 2025 provisoires.')
})
