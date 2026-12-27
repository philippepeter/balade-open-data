import { readFileSync } from 'node:fs'
import { parse } from 'csv-parse/sync'
import { describe, expect, test } from 'vitest'
import { controler } from '../collecte/controle.ts'
import { construireImmobilier, type LigneDvf } from '../collecte/sources/immobilier.ts'
import extraitDpe from './extraits/dpe.json' with { type: 'json' }

const lire = (f: string) => parse(readFileSync(new URL(`./extraits/${f}`, import.meta.url)), { columns: true }) as LigneDvf[]
const questions = construireImmobilier(lire('dvf-total.csv'), lire('dvf-mensuel.csv'), extraitDpe.aggs)
const q = (id: string) => questions.find((x) => x.id === id)!
const SANS_DONNEES = ['Moselle', 'Bas-Rhin', 'Haut-Rhin', 'Mayotte']

test('produit quatre questions valides', () => {
  expect(questions.map((x) => x.id)).toEqual(['immobilier-plus-cher', 'immobilier-maison-appartement', 'immobilier-evolution', 'immobilier-dpe'])
  expect(controler({ questions }, null)).toEqual([])
})

test('le classement va du plus cher au moins cher, sans commune ni département vide', () => {
  const p = q('immobilier-plus-cher').points
  expect(p[0]).toMatchObject({ x: 'Paris', y: 10125 })
  expect(p.at(-1)!.x).toBe('Creuse')
  expect(p.map((x) => x.x)).not.toContain("L'Abergement-Clemenciat")
  for (const nom of SANS_DONNEES) expect(p.map((x) => x.x)).not.toContain(nom)
})

test.each(SANS_DONNEES)('%s reste au choix, sans valeur inventée', (nom) => {
  const p = q('immobilier-evolution').points.filter((x) => x.territoire === nom)
  expect(p).toHaveLength(20)
  expect(p.every((x) => x.y === null)).toBe(true)
})

test('l’évolution regroupe 60 mois en 20 trimestres', () => {
  const p = q('immobilier-evolution').points.filter((x) => x.territoire === 'France')
  expect(p[0]!.x).toBe('2021-T3')
  expect(p.at(-1)!.x).toBe('2026-T2')
  expect(p).toHaveLength(20)
})

test('un trimestre pondère les mois par leurs ventes', () => {
  const mois = (annee_mois: string, ventes: string, prix: string) =>
    ({ code_geo: 'nation', echelle_geo: 'nation', annee_mois, nb_ventes_apt_maison: ventes, med_prix_m2_apt_maison: prix }) as LigneDvf
  const lignes = [
    ...['2022-01', '2022-02', '2022-03'].map((m, i) => mois(m, i ? '100' : '200', i ? '1000' : '2000')),
    ...['2023-01', '2023-02', '2023-03'].map((m) => mois(m, '100', '3000')),
    mois('2023-04', '100', '9000'),
  ]
  const [, , evolution] = construireImmobilier(lire('dvf-total.csv'), lignes, extraitDpe.aggs)
  expect(evolution!.points.filter((p) => p.territoire === 'France').map((p) => [p.x, p.y])).toEqual([['2022-T1', 1500], ['2023-T1', 3000]])
})

test('la phrase compare deux fois le même trimestre', () => {
  expect(q('immobilier-evolution').retenir).toMatch(/2e trimestre 2022.*2e trimestre 2026/)
})

test('les étiquettes vont de A à G et font 100 %', () => {
  const p = q('immobilier-dpe').points
  expect(p.map((x) => x.x)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
  expect(p.reduce((s, x) => s + x.y!, 0)).toBeCloseTo(100, 1)
})

test('une étiquette absente fait échouer la collecte au lieu de valoir 0', () => {
  expect(() => construireImmobilier(lire('dvf-total.csv'), lire('dvf-mensuel.csv'), extraitDpe.aggs.filter((a) => a.value !== 'G'))).toThrow('G')
})

test('un classement sans la plupart des départements est refusé', () => {
  const total = lire('dvf-total.csv')
  const coupe = [...total.filter((l) => l.echelle_geo === 'nation'), ...total.filter((l) => l.echelle_geo === 'departement').slice(0, 25)]
  expect(() => construireImmobilier(coupe, lire('dvf-mensuel.csv'), extraitDpe.aggs)).toThrow('départements')
})

describe('la phrase d’évolution raconte aussi le trajet', () => {
  const phrase = (prix: number[]) => {
    const lignes = prix.flatMap((p, n) =>
      [1, 2, 3].map((m) => ({
        code_geo: 'nation', echelle_geo: 'nation', annee_mois: `${2022 + Math.floor(n / 4)}-${String((n % 4) * 3 + m).padStart(2, '0')}`,
        nb_ventes_apt_maison: '10', med_prix_m2_apt_maison: String(p),
      })),
    ) as unknown as LigneDvf[]
    return construireImmobilier(lire('dvf-total.csv'), lignes, extraitDpe.aggs)[2]!.retenir.replace(/[\u00a0\u202f]/g, ' ')
  }
  test('retour au point de départ après une hausse et une baisse', () => {
    expect(phrase([2000, 2200, 1800, 1900, 2001])).toBe(
      'Entre le 1er trimestre 2022 et le 1er trimestre 2023, le prix du m² en France a retrouvé son niveau : 2 000 €, puis 2 001 €. Entre-temps, il est monté à 2 200 € (2e trimestre 2022), puis descendu à 1 800 € (3e trimestre 2022).',
    )
  })
  test('vraiment stable', () => {
    expect(phrase([2000, 2005, 1995, 2000, 2001])).toContain('est resté stable, de 2 000 € à 2 001 €.')
    expect(phrase([2000, 2005, 1995, 2000, 2001])).not.toContain('Entre-temps')
  })
  test('hausse régulière', () => {
    expect(phrase([2000, 2050, 2100, 2150, 2200])).toMatch(/a augmenté de 10,0 %, de 2 000 € à 2 200 €\.$/)
  })
})
