import { expect, test } from 'vitest'
import { compte, direEcart, evolution, extremes, liste, rang } from '../collecte/phrases.ts'

const points = (...ys: (number | null)[]) => ys.map((y, i) => ({ x: String(i), y }))

test.each([[100, 102, 'hausse'], [100, 98, 'baisse'], [100, 100.5, 'stable'], [-2, -1, 'hausse'], [0, 3, 'hausse'], [0, 0, 'stable']])('de %d à %d : %s', (a, b, attendu) => {
  expect(evolution(a, b)).toBe(attendu)
})
test('garde les cinq premiers et les cinq derniers, par ordre décroissant', () => {
  const e = extremes(points(...Array.from({ length: 30 }, (_, i) => i)))
  expect(e.map((p) => p.y)).toEqual([29, 28, 27, 26, 25, 4, 3, 2, 1, 0])
})
test('ne répète aucun point et écarte les valeurs absentes', () => {
  expect(extremes(points(1, null, 3, 2)).map((p) => p.y)).toEqual([3, 2, 1])
})
test.each([[['a'], 'a'], [['a', 'b'], 'a et b'], [['a', 'b', 'c'], 'a, b et c']])('énumère %j', (l, attendu) => {
  expect(liste(l)).toBe(attendu)
})
test.each([[4184, 16322, "3,9 fois plus qu'en 1985"], [100, 126, "26 % de plus qu'en 1985"], [100, 67, "33 % de moins qu'en 1985"], [100, 100.6, "presque autant qu'en 1985"]])('de %d à %d, comparé à la première année', (avant, apres, attendu) => {
  expect(direEcart(avant, apres, '1985').replace(/\u00a0/g, ' ')).toBe(attendu)
})
test('le classement se fait avant l’arrondi', () => {
  expect(extremes([{ x: 'Finistère', y: 0.12 }, { x: 'Morbihan', y: 0.08 }, { x: 'Aube', y: 19.94 }], 5, 1)).toEqual([{ x: 'Aube', y: 19.9 }, { x: 'Finistère', y: 0.1 }, { x: 'Morbihan', y: 0.1 }])
})

test('un rang et un compte s’accordent', () => {
  expect([1, 2, 15].map(rang)).toEqual(['1re', '2e', '15e'])
  expect([0, 1, 2].map((n) => compte(n, 'département'))).toEqual(['aucun département', '1 département', '2 départements'].map((t) => t.replace(/(\d) /, '$1\u00a0')))
})
