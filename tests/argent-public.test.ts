import { expect, test } from 'vitest'
import type { SerieBdm } from '../collecte/lecteurs.ts'
import { choisirFichier, foyersDe, lireIrcom, type Impot } from '../collecte/ircom.ts'
import { construireArgentPublic } from '../collecte/sources/argent-public.ts'
import { europe, extrait, lisible, series, verifier } from './outils/economie.ts'

const [dette, montant] = ['010777608', '010777616'].map((id) => series('dette.xml').get(id)!) as [SerieBdm, SerieBdm]
const depenses = europe('depenses.json')
const impots = JSON.parse(extrait('ircom-totaux.json').toString()) as Impot[]
const questions = construireArgentPublic(dette, montant, depenses, impots, 2024)
const q = (id: string) => questions.find((x) => x.id === id)!

test('trois questions valides', () => {
  verifier(questions, ['argent-public-dette', 'argent-public-depenses', 'argent-public-impot'])
})
test('la dette est comparée à son premier trimestre', () => {
  const { points, retenir } = q('argent-public-dette')
  expect(points[0]).toEqual({ x: '1995-T4', y: 57.8 })
  expect(points.at(-1)).toEqual({ x: '2026-T3', y: 119.6 })
  expect(lisible(retenir)).toContain('119,6 %')
  expect(lisible(retenir)).toContain('57,8 %')
})
test('les dix domaines de la dernière année complète totalisent 100', () => {
  const { points, periode, retenir } = q('argent-public-depenses')
  expect(periode.fin).toBe('2024')
  expect(points).toHaveLength(10)
  expect(points[0]!.y).toBe(41.5)
  expect(Math.abs(points.reduce((s, p) => s + p.y!, 0) - 100)).toBeLessThanOrEqual(0.5)
  expect(lisible(retenir)).toMatch(/^En 2024, sur 100 € dépensés, 41,5 € vont à la protection sociale/)
})
test('l’impôt est une moyenne par foyer, imposé ou non', () => {
  const { points, retenir, graphique } = q('argent-public-impot')
  expect(graphique.coupure).toBe(5)
  expect(points[0]).toEqual({ x: 'Paris', y: 8689 })
  expect(points.at(-1)).toEqual({ x: 'Mayotte', y: 612 })
  expect(lisible(retenir)).toMatch(/\d+ % des foyers/)
})
test('aucune limite ne parle du prélèvement forfaitaire : la notice dit qu’il est compris', () => {
  expect(q('argent-public-impot').limite).not.toContain('forfaitaire')
})
test('des départements manquants font échouer la collecte', () => {
  expect(() => construireArgentPublic(dette, montant, depenses, impots.slice(0, 80), 2024)).toThrow('départements')
  expect(() => construireArgentPublic(dette, montant, depenses, impots.filter((d) => d.code !== '75'), 2024)).toThrow('Paris')
})

test('le fichier retenu est celui des revenus les plus récents', () => {
  const jeu = JSON.parse(extrait('ircom-jeu.json').toString())
  expect(choisirFichier(jeu)).toEqual({ annee: 2024, url: expect.stringContaining('ircom-2025-revenus-2024.zip') })
  expect(() => choisirFichier({ resources: jeu.resources.filter((r: { format: string }) => r.format !== 'zip') })).toThrow('IRCOM')
})
test('l’archive donne le total de chaque département, sans les régions ni l’étranger', () => {
  const lus = lireIrcom(extrait('ircom.zip'))
  expect(lus.map((d) => d.code).sort()).toEqual(['05', '2A', '971', '976'])
  expect(lus.find((d) => d.code === '2A')).toEqual({ code: '2A', foyers: 104156, impot: 223972.899, imposes: 49631 })
  for (const d of lus) expect(d).toEqual(impots.find((i) => i.code === d.code))
})
test('un total secret est refusé en nommant le département', () => {
  expect(() => foyersDe([['2A0', '', 'CORSE-DU-SUD', 'Total', 104156, 3310084, 'n.c.', 49631]], '2A0.xls')).toThrow('2A0')
  expect(() => foyersDe([['2A0', '', 'CORSE-DU-SUD', '0 à 10 000', 1, 2, 3, 4]], '2A0.xls')).toThrow('2A0')
})

test('la dette est aussi donnée en euros, au même trimestre', () => {
  expect(lisible(q('argent-public-dette').retenir)).toContain("Au 3e trimestre 2026, la dette publique atteint 3 631 milliards d'euros, soit 119,6 % de la richesse produite en un an")
  expect(() => construireArgentPublic(dette, { ...montant, points: montant.points.slice(0, -1) }, depenses, impots, 2024)).toThrow('2026-T3')
})
