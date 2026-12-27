import { expect, test } from 'vitest'
import { lireAdeme } from '../collecte/ademe.ts'
import { construireAgriculture } from '../collecte/sources/agriculture.ts'
import { lisible, verifier } from './outils/economie.ts'
import { ecolab, europe, extrait, json } from './outils/planete.ts'

const bio = ecolab('bio.csv', ['numerateur', 'denominateur', 'valeur'])
const [cultures, vaches, pesticides] = [europe('cultures.json'), europe('vaches.json'), europe('pesticides.json')]
const CHAMPS = ['Code_CIQUAL', 'Changement_climatique']
const empreintes = { lignes: lireAdeme(json('agribalyse.json'), CHAMPS, 'agribalyse'), version: '2026' }
const construire = (b = bio, c = cultures, e = empreintes) => construireAgriculture(b, c, vaches, pesticides, e)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('six questions complètes', () => {
  verifier(construire(), ['agriculture-bio', 'agriculture-bio-evolution', 'agriculture-cultures', 'agriculture-vaches', 'agriculture-pesticides', 'agriculture-empreinte'])
})
test('les départements les plus et les moins bio', () => {
  const q = question('agriculture-bio')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Alpes-de-Haute-Provence', y: 39.1 })
  expect(q.points.at(-1)).toEqual({ x: "Val-d'Oise", y: 1.5 })
  expect(q.limite).toContain('Paris')
  expect(q.limite).toContain('conversion')
  expect(() => construire(bio.filter((l) => l.code !== '33'))).toThrow('Gironde')
})
test('la part du bio se calcule sur les surfaces, pas sur la moyenne des départements', () => {
  const q = question('agriculture-bio-evolution')
  expect(q.points).toEqual([{ x: '2008', y: 2 }, { x: '2022', y: 10.5 }, { x: '2025', y: 10 }])
  expect(lisible(q.retenir)).toContain('10,0 %')
  expect(lisible(q.retenir)).toContain('maximum en 2022 (10,5 %)')
})
test('douze cultures sans recouvrement, la dernière année complète', () => {
  const q = question('agriculture-cultures')
  expect(q.points).toHaveLength(12)
  expect(q.periode.fin).toBe('2025')
  expect(q.points[0]).toEqual({ x: 'Blé tendre', y: 4492 })
  expect(q.points.map((p) => p.x)).toContain('Vigne')
  const sansLin = cultures.map((o) => (o.dims.crops === 'I2100' && o.dims.time === '2025' ? { ...o, y: null } : o))
  expect(question('agriculture-cultures', bio, sansLin).periode.fin).toBe('2024')
})
test('les vaches laitières, depuis 1959', () => {
  const q = question('agriculture-vaches')
  expect(q.points[0]).toEqual({ x: '1959', y: 7.85 })
  expect(q.points.at(-1)).toEqual({ x: '2025', y: 2.98 })
  expect(lisible(q.retenir)).toContain('16,2 millions')
})
test('les pesticides, par famille', () => {
  const q = question('agriculture-pesticides')
  expect(new Set(q.points.map((p) => p.serie))).toEqual(new Set(['Fongicides', 'Herbicides', 'Insecticides']))
  expect(lisible(q.retenir)).toContain('69 800 tonnes')
  expect(lisible(q.retenir)).toContain("14 % de plus qu'en 2011")
  expect(q.limite).toContain('2018')
})
test('l’empreinte des aliments, choisis par leur code', () => {
  const q = question('agriculture-empreinte')
  expect(q.points).toHaveLength(14)
  expect(q.points[0]).toEqual({ x: 'Agneau', y: 38.2 })
  expect(q.points.at(-1)).toEqual({ x: 'Pomme', y: 0.5 })
  expect(lisible(q.retenir)).toContain('27 fois')
  expect(() => construire(bio, cultures, { ...empreintes, lignes: empreintes.lignes.filter((l) => l.Code_CIQUAL !== '6200') })).toThrow('6200')
})
test('une réponse incomplète ou sans colonne est refusée', () => {
  const reponse = json('agribalyse.json') as object
  expect(() => lireAdeme({ ...reponse, total: 17 }, CHAMPS, 'agribalyse')).toThrow('incomplète')
  expect(() => lireAdeme(reponse, ['Inconnu'], 'agribalyse')).toThrow('Inconnu')
})
