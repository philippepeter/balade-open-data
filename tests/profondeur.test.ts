import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import type { Indicateur } from '../src/modele.ts'
import { projeter, ranger, reperesPays } from '../src/profondeur.ts'

const serie = (debut: number, ...v: number[]) => v.map((x, i) => [debut + i, x] as [number, number])
const indicateur = (valeurs: Indicateur['valeurs']) => ({ id: 'x', titre: '', domaine: '', unite: '', definition: '', source: { nom: '', url: '', licence: '' }, valeurs }) satisfies Indicateur

describe('ranger', () => {
  test('du plus haut au plus bas la dernière année, sur la période de la France', () => {
    const { annees, rangees } = ranger(indicateur({ FRA: serie(2000, 5, 6, 7), DEU: serie(1999, 1, 2, 3, 9, 4), IND: serie(2000, 1, 1, 2) }), ['IND', 'FRA', 'DEU'])
    expect(annees).toEqual([2000, 2001, 2002])
    expect(rangees.map((r) => [r.nom, r.valeurs])).toEqual([['Allemagne', [2, 3, 9]], ['France', [5, 6, 7]], ['Inde', [1, 1, 2]]])
  })
  test('laisse de côté un pays dont il manque une année', () => {
    const { rangees } = ranger(indicateur({ FRA: serie(2000, 5, 6, 7), DEU: serie(2000, 1, 2), ITA: [[2000, 1], [2002, 3]] }), ['FRA', 'DEU', 'ITA', 'ESP'])
    expect(rangees.map((r) => r.code)).toEqual(['FRA'])
  })
  test('sans la France, rien à montrer', () => {
    expect(() => ranger(indicateur({ DEU: serie(2000, 1) }), ['FRA', 'DEU'])).toThrow('France')
  })
  test('les vraies données gardent dix pays', () => {
    const { annees, rangees } = ranger(JSON.parse(readFileSync('data/pays/co2-habitant.json', 'utf8')) as Indicateur)
    expect(rangees).toHaveLength(10)
    expect(annees.length).toBeGreaterThan(30)
    for (const r of rangees) expect(r.valeurs).toHaveLength(annees.length)
  })
})

test('sur petit écran, on nomme les deux bouts, la France et un pays entre les deux', () => {
  expect(reperesPays(['USA', 'CHN', 'JPN', 'DEU', 'ITA', 'FRA', 'IND'])).toEqual(['USA', 'JPN', 'FRA', 'IND'])
  expect(reperesPays(['FRA', 'IND'])).toEqual(['FRA', 'IND'])
})

describe('projeter', () => {
  const vue = { angle: 0, distance: 15, plongee: 0.5, vise: 1, focale: 26 }
  test('le point visé tombe au centre', () => {
    const [x, y] = projeter([0, 1, 0], vue)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(0)
  })
  test('à droite va à droite, plus haut va plus haut, plus loin paraît plus petit', () => {
    expect(projeter([1, 1, 0], vue)[0]).toBeGreaterThan(0)
    expect(projeter([0, 2, 0], vue)[1]).toBeGreaterThan(0)
    expect(projeter([1, 1, -3], vue)[0]).toBeLessThan(projeter([1, 1, 3], vue)[0])
  })
})
