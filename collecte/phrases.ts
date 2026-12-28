import { nombre } from '../src/format.ts'
import type { Point } from '../src/modele.ts'

/** Un écart de moins de 1 % se lit comme une stabilité. */
export function evolution(avant: number, apres: number): 'hausse' | 'baisse' | 'stable' {
  const ecart = apres - avant
  if (Math.abs(ecart) <= 0.01 * Math.abs(avant)) return 'stable'
  return ecart > 0 ? 'hausse' : 'baisse'
}

export type Plein = Point & { y: number }
export const pleins = (points: Point[]) => points.filter((p): p is Plein => p.y !== null)

/** Les n plus fortes valeurs puis les n plus faibles, sans doublon. Le classement se fait avant l'arrondi. */
export function extremes(points: Point[], n = 5, decimales?: number): Plein[] {
  const tries = pleins(points).sort((a, b) => b.y - a.y || a.x.localeCompare(b.x, 'fr'))
  const garde = tries.length <= 2 * n ? tries : [...tries.slice(0, n), ...tries.slice(-n)]
  return decimales === undefined ? garde : garde.map((p) => ({ ...p, y: arrondir(p.y, decimales) }))
}

/** « 1re », « 11e » */
export const rang = (n: number) => (n === 1 ? '1re' : `${n}e`)
/** « aucun département », « 1 département » ou « 12 départements » */
export const compte = (n: number, mot: string) => (n ? nombre(n, n > 1 ? `${mot}s` : mot) : `aucun ${mot}`)

/** a, b et c */
export const liste = (mots: string[]) => new Intl.ListFormat('fr', { type: 'conjunction' }).format(mots)

export const maximum = <T extends { y: number }>(points: T[]) => points.reduce((a, b) => (b.y > a.y ? b : a))
export const minimum = <T extends { y: number }>(points: T[]) => points.reduce((a, b) => (b.y < a.y ? b : a))
export const arrondir = (v: number, decimales = 0) => Number(v.toFixed(decimales))

/** « 3,9 fois plus qu'en 1985 », « 33 % de moins qu'en 1990 » ou « presque autant qu'en 2009 ». */
export function direEcart(avant: number, apres: number, annee: string): string {
  if (evolution(avant, apres) === 'stable') return `presque autant qu'en ${annee}`
  const rapport = apres / avant
  if (rapport >= 2) return `${nombre(rapport, 'fois', 1)} plus qu'en ${annee}`
  return `${nombre(100 * Math.abs(rapport - 1), '%')} de ${rapport > 1 ? 'plus' : 'moins'} qu'en ${annee}`
}

export const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
