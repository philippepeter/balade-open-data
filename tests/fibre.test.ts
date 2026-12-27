import { expect, test } from 'vitest'
import { regrouperFibre } from '../collecte/fibre.ts'
import { lireZones, type Zone } from '../collecte/numerique.ts'
import { chercher } from '../src/communes.ts'
import { raconterFibre, type CommuneFibre } from '../src/fibre.ts'
import { extrait, flux } from './outils/circuler.ts'
import { lisible } from './outils/economie.ts'

const zones = await lireZones(flux(extrait('zones.csv')))
const fichiers = regrouperFibre(zones)

test('une commune sur deux lignes n’apparaît qu’une fois, avec tous ses locaux', () => {
  const aisne = fichiers['fibre/02']!
  expect(aisne).toMatchObject({ departement: 'Aisne', trimestre: '2026-T2' })
  expect(aisne.communes['02153']).toEqual({ nom: 'Cessières-Suzy', locaux: 405, fibre: 393, fermeture: '2029' })
  expect(chercher(aisne, 'cessieres suzy')).toBe('02153')
})
test('un fichier par département, et eux seulement', () => {
  expect(Object.keys(fichiers)).toHaveLength(101)
  expect(fichiers['fibre/975']).toBeUndefined()
  expect(() => regrouperFibre({ ...zones, zones: zones.zones.filter((z) => z.departement !== '15') })).toThrow('Cantal')
})
test('une grande ville ferme par étapes', () => {
  expect(fichiers['fibre/75']!.communes['75056']).toMatchObject({ nom: 'Paris', debut: '2028', fermeture: '2030' })
})
const zone = (commune: string, locaux: number, fibre: number, fin: string): Zone => ({ commune, nom: 'Essai', departement: '01', locaux, fibre, fermetures: Object.fromEntries(['2027', '2028', '2029'].map((a) => [a, a >= fin ? locaux : 0])) })
test('un nombre de locaux raccordables inconnu le reste', () => {
  const essai = regrouperFibre({ ...zones, zones: [...zones.zones, zone('01999', 100, 90, '2029'), { ...zone('01999', 40, 0, '2029'), fibre: null }] })['fibre/01']!
  expect(essai.communes['01999']).toMatchObject({ locaux: 140, fibre: null })
})
test('deux moitiés aux dates différentes, et trop de fibre', () => {
  const essai = regrouperFibre({ ...zones, zones: [...zones.zones, zone('01999', 100, 90, '2027'), zone('01999', 50, 80, '2029'), zone('01998', 0, 0, '2027')] })['fibre/01']!
  expect(essai.communes['01999']).toEqual({ nom: 'Essai', locaux: 150, fibre: 150, debut: '2027', fermeture: '2029' })
  expect(essai.communes['01998']!.fermeture).toBeNull()
})

const dire = (c: Partial<CommuneFibre>) => lisible(raconterFibre({ nom: 'Essai', locaux: 1000, fibre: 970, fermeture: '2028', ...c }, '2026-T2'))
test('la phrase', () => {
  expect(dire({})).toBe("Au 2e trimestre 2026, 97 % des 1 000 logements et locaux de la commune peuvent être raccordés à la fibre. La fermeture du réseau en cuivre, celui du téléphone fixe et de l'ADSL, y est prévue en 2028.")
  expect(dire({ debut: '2027' })).toContain('y est prévue par étapes, de 2027 à 2028.')
  expect(dire({ fermeture: '2025' })).toContain('y était prévue en 2025 au plus tard.')
  // Les fermetures de l'année ont pu avoir lieu dès janvier.
  expect(dire({ fermeture: '2026' })).toContain("y est programmée pour 2026 : elle a peut-être déjà eu lieu.")
  expect(dire({ debut: '2025', fermeture: '2026' })).toContain("y est programmée pour 2026 : elle a peut-être déjà eu lieu.")
  expect(dire({ debut: '2026', fermeture: '2030' })).toContain('y est programmée par étapes, de 2026 à 2030 : elle a peut-être déjà commencé.')
  expect(dire({ debut: '2025', fermeture: '2030' })).toContain('y est programmée par étapes, de 2025 à 2030 : elle a peut-être déjà commencé.')
  expect(dire({ fibre: null })).toContain("la part des 1 000 logements et locaux de la commune raccordables à la fibre n'est pas disponible.")
  expect(dire({ fermeture: null })).toContain("n'est pas connue")
})
test('jamais 100 % s’il manque un local, ni 0 % s’il y en a un', () => {
  expect(dire({ fibre: 1000 })).toContain('les 1 000 logements et locaux de la commune peuvent tous être raccordés')
  expect(dire({ fibre: 999 })).toContain('plus de 99 % des')
  expect(dire({ fibre: 1 })).toContain('moins de 1 % des')
  expect(dire({ fibre: 0 })).toContain("aucun des 1 000 logements et locaux de la commune ne peut encore être raccordé")
  expect(dire({ locaux: 0, fibre: 0, fermeture: null })).toContain('aucun logement ni local')
})
