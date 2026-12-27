import { expect, test } from 'vitest'
import { construireSuperieur } from '../collecte/sources/superieur.ts'
import { lisible, verifier } from './outils/economie.ts'
import { lignes } from './outils/vivre.ts'

const [effectifs, villes, pays, theses] = [lignes('etudiants.json'), lignes('villes.json'), lignes('etrangers.json'), lignes('theses.json')]
const construire = (p = pays, t = theses) => construireSuperieur(effectifs, villes, p, t)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('quatre questions complètes', () => {
  verifier(construire(), ['superieur-etudiants', 'superieur-villes', 'superieur-pays', 'superieur-theses'])
})
test('les étudiants depuis 2001', () => {
  const q = question('superieur-etudiants')
  expect(q.points).toHaveLength(25)
  expect([q.points[0], q.points.at(-1)]).toEqual([{ x: '2001', y: 2169633 }, { x: '2025', y: 2887654 }])
  expect(lisible(q.retenir)).toContain('3,06 millions')
  expect(lisible(q.retenir)).toContain('33,1 % de plus')
})
test('deux définitions ne se mélangent pas : ni double inscription ni apprentis depuis 2015', () => {
  const annee = (a: string) => question('superieur-etudiants').points.find((p) => p.x === a)!.y
  expect(annee('2014')).toBe(2480044)
  expect(annee('2015')).toBe(2579482 - 60095)
})
test('les dix plus grandes villes étudiantes', () => {
  const q = question('superieur-villes')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Paris', y: 836727 })
  expect(lisible(q.retenir)).toContain('27,3 %')
})
test('les pays d’origine, sans les cases masquées', () => {
  const q = question('superieur-pays')
  expect(q.points.map((p) => p.x).slice(0, 3)).toEqual(['Maroc', 'Algérie', 'Chine'])
  expect(q.points).toHaveLength(10)
  expect(q.retenir).not.toContain('surtout')
  expect(lisible(q.retenir)).toContain('25,5 % du total')
  const masque = pays.map((l) => (l.rentree === '2025' && l.iso3 === 'MAR' ? { ...l, total_mobiles: '<5' } : l))
  expect(question('superieur-pays', masque).points[0]!.x).toBe('Algérie')
  expect(() => construire(pays.map((l) => ({ ...l, total_mobiles: '<5' })))).toThrow('étudiants étrangers')
})
test('les thèses par domaine, femmes et hommes', () => {
  const q = question('superieur-theses')
  expect(q.points).toHaveLength(20)
  expect(q.points.slice(0, 2)).toEqual([{ x: 'Biologie, médecine et santé', y: 1750, serie: 'Femmes' }, { x: 'Biologie, médecine et santé', y: 1148, serie: 'Hommes' }])
  expect(lisible(q.retenir)).toContain('2 898 thèses')
  expect(lisible(q.retenir)).toContain('21,5 %')
  expect(q.periode.fin).toBe('2025')
})
test('une année de thèses incomplète est écartée', () => {
  const partiel = theses.map((l) => (l.annee_soutenance === '2025' ? { ...l, total: 100, femmes: 50, hommes: 50 } : l))
  expect(question('superieur-theses', pays, partiel).periode.fin).toBe('2024')
})
