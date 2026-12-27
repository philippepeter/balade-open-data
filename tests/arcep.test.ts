import { expect, test } from 'vitest'
import { choisirEnquete, serieAnnuelle, serieTrimestrielle } from '../collecte/arcep.ts'
import { lireFeuilles } from '../collecte/classeurs.ts'
import { extrait, feuille } from './outils/circuler.ts'

test('seulement les feuilles demandées, et aucune en silence', () => {
  const lues = lireFeuilles(extrait('fibre.xlsx'), ['FttH', 'Départements'])
  expect(Object.keys(lues)).toEqual(['FttH', 'Départements'])
  expect(lues['Départements']!.length).toBeGreaterThan(105)
  expect(() => lireFeuilles(extrait('fibre.xlsx'), ['FttH', 'Cantons'])).toThrow('feuille « Cantons » absente')
})

const annuel = feuille('observatoire.xlsx', 'Open Data')
test('une série par an, sans la colonne d’évolution', () => {
  const sms = serieAnnuelle(annuel, 'SMS')
  expect(sms).toHaveLength(26)
  expect(sms[0]).toEqual({ x: '2000', y: 1471 })
  expect(sms.at(-1)!.x).toBe('2025')
  expect(sms.at(-1)!.y).toBeCloseTo(64780.66, 1)
  expect(() => serieAnnuelle(annuel, 'Télégrammes')).toThrow('« Télégrammes » absent')
})
test('le même libellé dans deux blocs', () => {
  // « Trafic de données mensuel moyen par carte » existe pour toutes les cartes, puis pour les forfaits seuls.
  const lignes = [...annuel, ['', '', 'Forfaits'], ['', '', 'Trafic de données mensuel moyen par carte', '', 1, 1]]
  expect(() => serieAnnuelle(lignes, 'Trafic de données mensuel moyen par carte')).toThrow('2 fois')
  const cartes = serieAnnuelle(lignes, 'Trafic de données mensuel moyen par carte', 'Cartes SIM (hors MtoM)')
  expect(cartes.at(-1)!.y).toBeCloseTo(17.9, 1)
})

test('une série par trimestre, quelle que soit son écriture', () => {
  const total = serieTrimestrielle(feuille('fibre.xlsx', 'FttH'), 'Total des locaux raccordables', 'France')
  expect(total).toHaveLength(59)
  expect([total[0], total.at(-1)]).toEqual([{ x: '2012-T1', y: 1_776_000 }, { x: '2026-T3', y: 43_302_000 }])
  const taux = serieTrimestrielle(feuille('fibre.xlsx', 'Couverture'), 'France entière', 'Taux de locaux éligibles au FttH')
  expect(taux.at(-1)!.y).toBeCloseTo(0.957, 3)
  const inverse = [['', 'T4 2017', 'T1 2018'], ['Ain', 3, 4]]
  expect(serieTrimestrielle(inverse, 'Ain')).toEqual([{ x: '2017-T4', y: 3 }, { x: '2018-T1', y: 4 }])
  expect(() => serieTrimestrielle([['', 'T4 2017', '2017 T4'], ['Ain', 3, 4]], 'Ain')).toThrow('2017-T4 en double')
  expect(() => serieTrimestrielle(inverse, 'Aube')).toThrow('« Aube » absent')
})

test('le classeur de la dernière enquête mobile', () => {
  const page = '<a href="../index.html">last</a><a href="2025_QoS_indicateurs_globaux.xlsx">a</a><a href="2026_QoS_indicateurs_globaux.xlsx" class="x">b</a><a href="2026_data.csv">c</a>'
  expect(choisirEnquete(page)).toEqual({ annee: '2026', fichier: '2026_QoS_indicateurs_globaux.xlsx' })
  expect(() => choisirEnquete('<a href="2026_data.csv">c</a>')).toThrow('enquête mobile : classeur introuvable')
})
