import { expect, test } from 'vitest'
import { THEMES, UNIVERS } from '../src/themes.ts'

test('29 thèmes distincts dans 6 univers', () => {
  expect(UNIVERS).toHaveLength(6)
  expect(THEMES).toHaveLength(29)
  expect(new Set(THEMES.map((t) => t.id)).size).toBe(29)
  for (const u of UNIVERS) expect(THEMES.some((t) => t.univers === u.id)).toBe(true)
  for (const t of THEMES) expect(UNIVERS.some((u) => u.id === t.univers)).toBe(true)
})
test('les thèmes prêts sont annoncés ouverts', () => {
  expect(THEMES.filter((t) => t.pret).map((t) => t.id).sort()).toEqual(['agriculture', 'argent-public', 'climat', 'commerce', 'croissance', 'culture', 'eau', 'education', 'elections', 'emploi', 'energie', 'entreprises', 'epargne', 'immobilier', 'justice', 'monde', 'nature', 'numerique', 'population', 'prix', 'risques', 'sante', 'securite', 'solidarite', 'sport', 'superieur', 'territoires', 'tourisme', 'transports'])
})
test('les passerelles mènent à d’autres thèmes existants', () => {
  for (const t of THEMES) {
    expect(t.voirAussi.length).toBeGreaterThan(0)
    expect(t.voirAussi).not.toContain(t.id)
    for (const v of t.voirAussi) expect(THEMES.map((x) => x.id)).toContain(v)
  }
})
