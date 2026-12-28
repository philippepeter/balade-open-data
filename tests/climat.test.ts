import { readFileSync } from 'node:fs'
import { parse } from 'csv-parse/sync'
import { expect, test } from 'vitest'
import { controler } from '../collecte/controle.ts'
import { STATIONS, construireClimat, type LigneMens } from '../collecte/sources/climat.ts'

const lignes = parse(readFileSync(new URL('./extraits/mens.csv', import.meta.url)), { columns: true, delimiter: ';' }) as LigneMens[]
const questions = construireClimat(lignes, 2026)
const q = (id: string, liste = questions) => liste.find((x) => x.id === id)!

test('produit quatre questions valides', () => {
  expect(questions.map((x) => x.id)).toEqual(['climat-plus-chaud', 'climat-jours-chauds', 'climat-gel', 'climat-pluie'])
  expect(controler({ questions }, null)).toEqual([])
})

test('l’année en cours est exclue même si ses 12 mois sont déjà publiés', () => {
  expect(lignes.some((l) => l.AAAAMM === '202612')).toBe(true)
  for (const id of ['climat-plus-chaud', 'climat-jours-chauds', 'climat-gel']) expect(q(id).points.at(-1)!.x).toBe('2025')
})

test('un seul mois manquant dans une station exclut l’année', () => {
  const troue = lignes.filter((l) => !(l.NUM_POSTE.trim() === '06088001' && l.AAAAMM === '200307'))
  const annees = q('climat-plus-chaud', construireClimat(troue, 2026)).points.map((p) => p.x)
  expect(annees).not.toContain('2003')
  expect(annees).toContain('2004')
})

test('un mois présent mais vide exclut aussi l’année', () => {
  const vide = lignes.map((l) => (l.NUM_POSTE === '06088001' && l.AAAAMM === '200307' ? { ...l, TM: '' } : l))
  expect(q('climat-plus-chaud', construireClimat(vide, 2026)).points.map((p) => p.x)).not.toContain('2003')
})

test('reconnaît les numéros de station entourés d’espaces', () => {
  expect(construireClimat(lignes.map((l) => ({ ...l, NUM_POSTE: ` ${l.NUM_POSTE} ` })), 2026)).toEqual(questions)
})

test('la pluie classe les 12 villes, de la plus à la moins arrosée', () => {
  const p = q('climat-pluie').points
  expect(p.map((x) => x.x).sort()).toEqual(STATIONS.map((s) => s.ville).sort())
  expect(p.map((x) => x.y)).toEqual(p.map((x) => x.y!).sort((a, b) => b - a))
  expect(p[0]!.x).toBe('Brest')
})

test('la phrase compare 1961-1990 aux dix dernières années', () => {
  expect(q('climat-plus-chaud').retenir).toContain('1961-1990')
  expect(q('climat-plus-chaud').retenir).toContain('2016-2025')
})

test('les mesures récentes peuvent encore changer, et c’est dit', () => {
  const [chaud, , , pluie] = construireClimat(lignes, 2026)
  expect(chaud!.limite).toContain('Les mesures des deux dernières années peuvent encore être corrigées.')
  expect(pluie!.limite).not.toContain('corrigées')
})
