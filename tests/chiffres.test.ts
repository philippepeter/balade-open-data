import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import { chiffresCles } from '../src/chiffres.ts'
import { lirePeriode } from '../src/format.ts'
import type { Question, ThemePret } from '../src/modele.ts'
import { THEMES } from '../src/themes.ts'

const dossier = new URL('../data/questions/', import.meta.url)
const questions = readdirSync(dossier).map((f) => JSON.parse(readFileSync(new URL(f, dossier), 'utf8')) as Question)

test.each(THEMES.filter((t) => t.pret).map((t) => t.id as ThemePret))('%s a trois chiffres clés datés', (theme) => {
  const chiffres = chiffresCles(theme, questions)
  expect(chiffres).toHaveLength(3)
  for (const c of chiffres) {
    expect(c.valeur).toMatch(/\d/)
    expect(c.valeur).not.toContain('non disponible')
    expect(c.detail).toMatch(/\d{4}/)
  }
})

test('les périodes se lisent en français', () => {
  expect(lirePeriode('2021-T3')).toBe('3e trimestre 2021')
  expect(lirePeriode('2022-T1')).toBe('1er trimestre 2022')
  expect(lirePeriode('2021-07')).toBe('juillet 2021')
  expect(lirePeriode('2025')).toBe('2025')
})

const publiees = readdirSync('data/questions').map((f) => JSON.parse(readFileSync(`data/questions/${f}`, 'utf8')) as Question)
const modifier = (id: string, y: (p: Question['points'][number]) => number | null) => publiees.map((q) => (q.id === id ? { ...q, points: q.points.map((p) => ({ ...p, y: y(p) })) } : q))
test('des prix qui baissent se lisent comme une baisse', () => {
  const [c] = chiffresCles('prix', modifier('prix-inflation', () => -0.4))
  expect(c!.valeur).toMatch(/^0,4/)
  expect(c!.nom).toContain('baisse')
})
test('le commerce annonce son solde dans le bon sens', () => {
  const [deficit] = chiffresCles('commerce', modifier('commerce-solde', (p) => (p.serie === 'Exportations' ? 100 : 150)))
  const [excedent] = chiffresCles('commerce', modifier('commerce-solde', (p) => (p.serie === 'Exportations' ? 150 : 100)))
  expect([deficit!.valeur, excedent!.valeur].map((v) => v.replace(/\s/g, ' '))).toEqual(['50,0 Md€', '50,0 Md€'])
  expect(deficit!.nom).toContain('déficit')
  expect(excedent!.nom).toContain('excédent')
})
