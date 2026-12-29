import type { Indicateur } from '../src/modele.ts'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { COLLECTEURS_PAYS, INDICATEURS, codesPays, lireBanqueMondiale, lireMontants, lireFmi, lireOwid } from '../collecte/sources/pays.ts'

const extrait = (f: string) => readFileSync(new URL(`./extraits/${f}`, import.meta.url), 'utf8')
const codes = codesPays(JSON.parse(extrait('pays-liste.json')))
const croissant = (s: [number, number][]) => s.every(([a], i) => i === 0 || a > s[i - 1]![0])

test('les agrégats ne sont pas des pays', () => {
  expect([...codes].sort()).toEqual(['DEU', 'FRA', 'PRK', 'XKX'])
})

test('Banque mondiale : sans agrégat ni valeur vide, par année croissante', () => {
  const brut = JSON.parse(extrait('pays-banque-mondiale.json'))
  expect(brut[1].some((l: { value: null }) => l.value === null)).toBe(true)
  const v = lireBanqueMondiale(brut, codes)
  expect(Object.keys(v).sort()).toEqual(['DEU', 'FRA', 'PRK', 'XKX'])
  expect(croissant(v.FRA!)).toBe(true)
  expect(v.FRA!.every(([, y]) => typeof y === 'number' && y > 70)).toBe(true)
})

test('FMI : les prévisions sont écartées', () => {
  const v = lireFmi(JSON.parse(extrait('pays-fmi.json')), codes, 2026)
  expect(v.FRA!.at(-1)).toEqual([2025, 115.5])
  expect(v.WEOWORLD).toBeUndefined()
})

test('FMI : le Kosovo est reconnu sous son code propre', () => {
  expect(lireFmi({ values: { GGXWDG_NGDP: { UVK: { '2024': 17 } } } }, codes, 2026)).toEqual({ XKX: [[2024, 17]] })
})

test('Our World in Data : seuls les pays restent, Kosovo compris', () => {
  const v = lireOwid(extrait('pays-owid.csv'), codes)
  expect(Object.keys(v).sort()).toEqual(['FRA', 'XKX'])
  expect(v.FRA!.at(-1)).toEqual([2025, 41.44])
})

test('23 indicateurs distincts et documentés', () => {
  expect(new Set(INDICATEURS.map((i) => i.id)).size).toBe(23)
  for (const i of INDICATEURS) {
    expect(i.definition.length).toBeGreaterThan(20)
    expect(i.source.licence).toBeTruthy()
  }
})

test('chaque organisme a son propre collecteur', () => {
  expect(COLLECTEURS_PAYS.map((c) => c.nom)).toEqual(['pays', 'dette', 'electricite'])
})

test('le montant de la dette : la part appliquée au PIB de la même année', () => {
  const dette = { FRA: [[2024, 113], [2025, 115.5]], XKX: [[2025, 17]] } as Indicateur['valeurs']
  expect(lireMontants(dette, { FRA: [[2025, 3382.595]] })).toEqual({ FRA: [[2025, 3907]] })
  expect(() => lireMontants(dette, {})).toThrow('France')
})
