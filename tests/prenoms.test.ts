import { expect, test } from 'vitest'
import { lireEcritures, rangerPrenoms } from '../collecte/prenoms.ts'
import { normaliser, raconter, trouver, type Prenoms } from '../src/prenoms.ts'
import { lisible } from './outils/economie.ts'
import { insee, json } from './outils/vivre.ts'

const observations = insee('prenoms.json')
const ecritures = lireEcritures(json('prenoms-ecriture.json'))
const prenoms = rangerPrenoms(observations, ecritures)

test.each([['  Zoé ', 'ZOE'], ['lea', 'LEA'], ['jean pierre', 'JEAN-PIERRE'], ['Jean‑Pierre', 'JEAN-PIERRE'], ['Maël', 'MAEL'], ["N'Golo", 'N-GOLO'], ['', '']])('%o se cherche %o', (saisie, cle) => {
  expect(normaliser(saisie)).toBe(cle)
})
test('l’orthographe vient de l’Insee, la plus donnée l’emporte', () => {
  expect(prenoms.noms).toHaveProperty('Léa')
  expect(prenoms.noms).not.toHaveProperty('Lea')
  expect(Object.keys(prenoms.noms).filter((n) => /_|^[A-Z]{2}/.test(n))).toEqual([])
  expect(Object.keys(prenoms.noms)).toContain('Élodie')
  expect(prenoms).toMatchObject({ debut: 1900, fin: 2025 })
})
test('trouver Marie', () => {
  const marie = trouver(prenoms, 'marie')!
  expect(marie.nom).toBe('Marie')
  const filles = marie.points.filter((p) => p.serie === 'Filles')
  expect(filles).toHaveLength(126)
  expect(filles[0]).toEqual({ x: '1900', y: 48695, serie: 'Filles' })
})
const essai: Prenoms = { debut: 2000, fin: 2004, rangs: 100, noms: { Camille: { F: [[2000, [10, 30]], [2004, [20]]], M: [[2001, [7]]] } } }
test('hors classement : non disponible, pas zéro', () => {
  const { points } = trouver(essai, 'CAMILLE')!
  expect(points.filter((p) => p.serie === 'Filles').map((p) => p.y)).toEqual([10, 30, null, null, 20])
  expect(points.filter((p) => p.serie === 'Garçons').map((p) => p.y)).toEqual([null, 7, null, null, null])
})
test.each(['Xylophone', '', '   ', 'toString', '__proto__'])('%o n’est pas dans la liste', (saisie) => {
  expect(trouver(prenoms, saisie)).toBeNull()
})
test('raconter un prénom', () => {
  const phrase = lisible(raconter(trouver(essai, 'camille')!, essai))
  expect(phrase).toContain('Filles : Camille a connu son record en 2001, avec 30 naissances. Il était encore dans les 100 premiers en 2004.')
  expect(phrase).toContain("Garçons : Camille a connu son record en 2001, avec 7 naissances. Il n'est plus dans les 100 premiers depuis 2002.")
})
test('un prénom sans écriture connue est refusé', () => {
  expect(() => rangerPrenoms(observations, new Map())).toThrow('écriture')
})
