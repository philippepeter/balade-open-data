import { describe, expect, test } from 'vitest'
import { graduation, decimalesPour, lireIntervalle, lireNombre, nombre, typo } from '../src/format.ts'

const lisible = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('nombre', () => {
  test('une valeur absente est dite non disponible', () => {
    expect(nombre(null)).toBe('non disponible')
  })
  test('zéro reste un zéro', () => {
    expect(lisible(nombre(0, '%'))).toBe('0 %')
  })
  test('arrondit et groupe les milliers à la française', () => {
    expect(lisible(nombre(1234.5, '€', 0))).toBe('1 235 €')
  })
  test('utilise la virgule décimale', () => {
    expect(nombre(12.34, undefined, 1)).toBe('12,3')
  })
})

describe('lireNombre', () => {
  test.each([['', null], ['  ', null], [null, null], [undefined, null], ['abc', null], ['0', 0], ['12.5', 12.5], ['-3', -3]])(
    'lit %j comme %j',
    (texte, attendu) => expect(lireNombre(texte)).toBe(attendu),
  )
})

describe('typographie', () => {
  test('la ponctuation haute ne passe jamais seule à la ligne', () => {
    expect(typo('Où ? Ici : « là »')).toBe('Où\u00a0? Ici\u00a0: «\u00a0là\u00a0»')
  })
  test('un prix s’affiche sans décimale, un taux avec', () => {
    expect(decimalesPour(816, '€')).toBe(0)
    expect(decimalesPour(816, '€/m²')).toBe(0)
    expect(decimalesPour(68997455, 'habitants')).toBe(0)
    expect(decimalesPour(532, 'mm')).toBe(0)
    expect(decimalesPour(36.8, '%')).toBe(1)
  })
  test('une période s’accorde avec son contenu', () => {
    expect(lireIntervalle('2021-T3', '2026-T2')).toBe('du 3e trimestre 2021 au 2e trimestre 2026')
    expect(lireIntervalle('1950', '2025')).toBe('de 1950 à 2025')
    expect(lireIntervalle('2025', '2025')).toBe('2025')
    expect(lireIntervalle('2021-07', "aujourd'hui")).toBe('depuis juillet 2021')
  })
})

test('une somme et une inversion ne se coupent pas en fin de ligne', () => {
  expect(typo("Que valent 100 € d'il y a 20 ans ?")).toBe("Que valent 100\u00a0€ d'il y a 20 ans\u00a0?")
  expect(typo("Quelles années l'activité a-t-elle reculé ?")).toContain('a-\u2060t-\u2060elle')
  expect(typo('Les prix montent-ils encore ? Peut-on ?')).toContain('montent-\u2060ils')
  expect(typo('169 pour 10 000 habitants en 2025')).toBe('169 pour 10\u00a0000 habitants en 2025')
})
test('le pluriel de million commence à deux', () => {
  expect([1.8, 1.96, 2.4, 0.5].map((v) => nombre(v, 'millions', 1).replace('\u00a0', ' '))).toEqual(['1,8 million', '2,0 millions', '2,4 millions', '0,5 million'])
  expect(nombre(1.2, 'milliards', 1)).toBe('1,2\u00a0milliard')
})

test('les graduations voisines ne se confondent jamais', () => {
  expect([0.3, 0.35, 0.4, 1, 1200].map(graduation).map((s) => s.replace(/\s/g, ' '))).toEqual(['0,3', '0,35', '0,4', '1', '1 200'])
  expect(graduation(0.1 + 0.2)).toBe('0,3')
})
