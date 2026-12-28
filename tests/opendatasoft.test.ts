import { expect, test } from 'vitest'
import { verifierCompte } from '../collecte/opendatasoft.ts'

const comptes = new Map([['Sport', 60], ['Culture', 50], ['', 5]])
test('sans valeurs multiples, la somme est exacte', () => {
  expect(() => verifierCompte(comptes, { total: 115 }, 'essai')).not.toThrow()
  expect(() => verifierCompte(comptes, { total: 116 }, 'essai')).toThrow('essai : 115')
  expect(() => verifierCompte(comptes, { total: 100 }, 'essai')).toThrow()
  expect(() => verifierCompte(comptes, { total: undefined }, 'essai')).toThrow()
})
test('avec des valeurs multiples, la somme dépasse le total mais aucun groupe ne manque', () => {
  expect(() => verifierCompte(comptes, { total: 100, groupes: 2 }, 'essai')).not.toThrow()
  expect(() => verifierCompte(comptes, { total: 116, groupes: 2 }, 'essai')).toThrow()
  expect(() => verifierCompte(comptes, { total: 100, groupes: 4 }, 'essai')).toThrow('essai : 2 groupes sur 4')
})
test('le portail compte les groupes à quelques unités près', () => {
  const beaucoup = new Map(Array.from({ length: 291 }, (_, i) => [String(i), 10]))
  expect(() => verifierCompte(beaucoup, { total: 2000, groupes: 300 }, 'essai')).not.toThrow()
  expect(() => verifierCompte(new Map([...beaucoup].slice(0, 100)), { total: 900, groupes: 288 }, 'essai')).toThrow('100 groupes sur 288')
})
