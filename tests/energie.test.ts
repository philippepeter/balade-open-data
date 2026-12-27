import { expect, test } from 'vitest'
import { construireEnergie, type LigneHeure, type LigneMois } from '../collecte/sources/energie.ts'
import { controler } from '../collecte/controle.ts'
import extraitHeures from './extraits/energie-heures.json' with { type: 'json' }
import extraitMois from './extraits/energie-mois.json' with { type: 'json' }

const mois = extraitMois.results as LigneMois[]
const heures = extraitHeures.results as LigneHeure[]
const questions = construireEnergie(mois, heures, 2026)
const q = (id: string) => questions.find((x) => x.id === id)!

test('produit quatre questions valides', () => {
  expect(questions.map((x) => x.id)).toEqual(['energie-heure-de-pointe', 'energie-origine', 'energie-hiver-ete', 'energie-solaire-eolien'])
  expect(controler({ questions }, null)).toEqual([])
})

test('garde les 48 demi-heures mesurées, dans l’ordre', () => {
  const x = q('energie-heure-de-pointe').points.map((p) => p.x)
  expect(x).toHaveLength(48)
  expect(x).toEqual([...x].sort())
})

test('la phrase cite l’heure du maximum', () => {
  const max = q('energie-heure-de-pointe').points.reduce((a, b) => (b.y! > a.y! ? b : a))
  expect(q('energie-heure-de-pointe').retenir).toContain(max.x.replace(':', ' h ').replace(' h 00', ' h'))
})

test('les parts de production font 100 %', () => {
  expect(q('energie-origine').points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 1)
})

test('l’année en cours, incomplète, est écartée', () => {
  expect(q('energie-solaire-eolien').points.at(-1)!.x).toBe('2025')
  expect(q('energie-origine').periode).toEqual({ debut: '2025', fin: '2025' })
})

test('ne dépend pas de l’ordre des lignes', () => {
  expect(construireEnergie([...mois].reverse(), [...heures].reverse(), 2026)).toEqual(questions)
})

test('l’hiver est comparé à l’été', () => {
  const y = q('energie-hiver-ete').points.map((p) => p.y!)
  expect(y).toHaveLength(12)
  expect(y[0]).toBeGreaterThan(y[6]!)
  expect(q('energie-hiver-ete').retenir).toMatch(/\d+\s% de plus/)
})

test('les heures du matin s’écrivent sans zéro initial', () => {
  expect(q('energie-heure-de-pointe').retenir).toContain('à 5 h')
})

test('une filière sans mesure fait échouer la collecte au lieu de valoir 0', () => {
  const troue = mois.map((l) => (l.annee === 2025 && l.mois === 3 ? { ...l, nucleaire: null } : l)) as LigneMois[]
  expect(() => construireEnergie(troue, heures, 2026)).toThrow('nucleaire')
})

test('l’année en cours est exclue même si décembre a commencé', () => {
  const enCours = mois.filter((l) => l.annee === 2025).map((l) => ({ ...l, annee: 2026 }))
  const liste = construireEnergie([...mois.filter((l) => l.annee !== 2026), ...enCours], heures, 2026)
  expect(liste.find((x) => x.id === 'energie-origine')!.periode.fin).toBe('2025')
})
