import { expect, test } from 'vitest'
import { compterPrelevements, type Prelevements } from '../collecte/robinet.ts'
import { compterSecours, type Secours } from '../collecte/secours.ts'
import { construireEau } from '../collecte/sources/eau.ts'
import { lisible, verifier } from './outils/economie.ts'
import { ecolab, extrait, flux, json } from './outils/planete.ts'

const prelevements = json('prelevements-eau.json') as Prelevements
const secours = json('secours.json') as Secours
const [usages, baignade] = [ecolab('eau-usages.csv', ['type_eau', 'usage_eau', 'valeur']), ecolab('baignade.csv', ['niveau_qualite_eau_baignade', 'valeur'])]
const construire = (p = prelevements, u = usages, b = baignade, s = secours) => construireEau(p, u, b, s)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!
const sans = <T extends object>(o: T, cle: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== cle)) as T

test('six questions complètes', () => {
  verifier(construire(), ['eau-robinet', 'eau-robinet-departements', 'eau-usages', 'eau-baignade', 'eau-sauvetages', 'eau-secourus'])
})

test('un prélèvement qui dessert plusieurs réseaux compte une fois', async () => {
  const p = await compterPrelevements(flux(extrait('prelevements-eau.csv'), 1000))
  expect(Object.keys(p)).toEqual(['2016', '2025', '2026'])
  expect(p['2025']!.microbes).toEqual([43, 17])
  // Un prélèvement sous dérogation est mesuré, sans dépasser la limite.
  expect(p['2025']!.chimie).toEqual([48, 14])
  expect(p['2016']!.chimie).toEqual([48, 17])
  expect(p['2025']!.departements).toEqual({ '01': [16, 4], '2A': [15, 5], '971': [17, 5] })
  expect(p['2025']!.mois).toEqual([8, 6, 0, 2, 3, 6, 5, 4, 8, 7, 6, 1])
  const entete = 'cddept,referenceprel,dateprel,plvconformitebacterio,plvconformitechimique\n'
  const derogation = await compterPrelevements(flux(Buffer.from(`${entete}001,1,2025-01-02,S,D\n001,2,2025-01-02,,S\n`)))
  expect(derogation['2025']!.chimie).toEqual([1, 0])
  expect(derogation['2025']!.microbes).toEqual([0, 0])
  await expect(compterPrelevements(flux(Buffer.from(`${entete}001,1,2025-01-02,S,Z\n`)))).rejects.toThrow('« Z »')
})

test('l’eau du robinet, années pleines seulement', () => {
  const q = question('eau-robinet')
  expect(q.points).toHaveLength(20)
  expect(q.points[0]).toEqual({ x: '2016', y: 2.45, serie: 'Microbes' })
  expect(q.points.slice(-2)).toEqual([{ x: '2025', y: 1.74, serie: 'Microbes' }, { x: '2025', y: 2.96, serie: 'Substances chimiques' }])
  expect(lisible(q.retenir)).toContain('En 2025, 1,7 % des prélèvements')
  expect(lisible(q.retenir)).toContain('4,1 % en 2024')
  expect(q.limite).toContain('ne veut pas dire que l\'eau est dangereuse')
  // Décembre arrivé en entier : l'année compte.
  const pleine = { ...prelevements, 2026: { ...prelevements['2025']!, chimie: [1000, 90] as [number, number] } }
  const suite = question('eau-robinet', pleine)
  expect(suite.periode.fin).toBe('2026')
  expect(lisible(suite.retenir)).toContain("C'est le plus haut pour la chimie depuis 2016.")
})
test('où une limite chimique est dépassée', () => {
  const q = question('eau-robinet-departements')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Aube', y: 19.9 })
  expect(q.points.at(-1)!.y).toBe(0.1)
  expect(lisible(q.retenir)).toContain('19,9 % (Aube)')
  const { 2025: annee } = prelevements
  const troue = { ...prelevements, 2025: { ...annee!, departements: sans(annee!.departements, '10') } }
  expect(() => construire(troue)).toThrow('Aube')
})
test('les usages de l’eau douce, dernière année fiable', () => {
  const q = question('eau-usages')
  expect(q.periode).toEqual({ debut: '2020', fin: '2020' })
  expect(q.points.map((p) => p.x)).toContain('Centrales électriques')
  expect(q.points).toHaveLength(5)
  expect(q.points.map((p) => p.y)).toEqual([...q.points.map((p) => p.y!)].sort((a, b) => b - a))
  expect(lisible(q.retenir)).toMatch(/30,7 milliards de m³ .* 45 % pour refroidir des centrales/)
  expect(q.limite).toContain("Prélever n'est pas consommer")
  expect(() => construire(prelevements, usages.filter((l) => l.usage_eau !== 'eau potable'))).toThrow('eau potable')
  expect(() => construire(prelevements, [...usages, { ...usages[0]!, annee: '2020', usage_eau: 'neige' }])).toThrow('neige')
})
test('la baignade, là où il y a assez de sites', () => {
  const q = question('eau-baignade')
  expect(q.points[0]).toEqual({ x: 'Savoie', y: 97.6 })
  expect(q.points.at(-1)).toEqual({ x: 'Pas-de-Calais', y: 0 })
  expect(lisible(q.retenir)).toContain('0,0 % (Pas-de-Calais)')
  expect(lisible(q.retenir)).toContain('106 sites')
  expect(q.limite).toContain('20 sites')
  expect(() => construire(prelevements, usages, baignade.filter((l) => l.code !== '40'))).toThrow('Landes')
})

test('les secours se comptent par année et par engin', async () => {
  const s = await compterSecours(flux(extrait('secours.csv'), 777))
  expect(s['1984']!.total).toBe(3)
  expect(s['1985']!.total).toBe(60)
  expect(s['2025']!.engins).toMatchObject({ nombre_flotteurs_plaisance_a_moteur_impliques: 27, nombre_flotteurs_plaisance_a_voile_impliques: 11, nombre_flotteurs_commerce_impliques: 9 })
  expect(s['2024']!.dernierJour).toBe('2024-12-31')
})
test('les opérations de secours, sans l’année en cours', () => {
  const q = question('eau-sauvetages')
  expect(q.points).toHaveLength(41)
  expect([q.points[0], q.points.at(-1)]).toEqual([{ x: '1985', y: 4184 }, { x: '2025', y: 16322 }])
  expect(lisible(q.retenir)).toContain('16 322 opérations, environ 45 par jour')
  expect(lisible(q.retenir)).toContain("3,9 fois plus qu'en 1985")
  expect(q.limite).toContain('logiciel en 2021')
  const finie = { ...secours, 2026: { ...secours['2026']!, dernierJour: '2026-12-31' } }
  expect(question('eau-sauvetages', prelevements, usages, baignade, finie).periode.fin).toBe('2026')
  expect(() => construire(prelevements, usages, baignade, sans(secours, '2010'))).toThrow('2010')
})
test('les engins, sans compter deux fois les totaux', () => {
  const q = question('eau-secourus')
  expect(q.points).toHaveLength(10)
  expect(q.points.slice(0, 3)).toEqual([{ x: 'Bateau à moteur', y: 5217 }, { x: 'Voilier', y: 3703 }, { x: 'Bateau de pêche', y: 1208 }])
  expect(lisible(q.retenir)).toContain('5 217')
})
