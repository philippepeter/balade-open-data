import type { Point } from '../src/modele.ts'

/** Un écart de moins de 1 % se lit comme une stabilité. */
export function evolution(avant: number, apres: number): 'hausse' | 'baisse' | 'stable' {
  const ecart = apres - avant
  if (Math.abs(ecart) <= 0.01 * Math.abs(avant)) return 'stable'
  return ecart > 0 ? 'hausse' : 'baisse'
}

export type Plein = Point & { y: number }
export const pleins = (points: Point[]) => points.filter((p): p is Plein => p.y !== null)

/** Les n plus fortes valeurs puis les n plus faibles, sans doublon. */
export function extremes(points: Point[], n = 5): Plein[] {
  const tries = pleins(points).sort((a, b) => b.y - a.y || a.x.localeCompare(b.x, 'fr'))
  return tries.length <= 2 * n ? tries : [...tries.slice(0, n), ...tries.slice(-n)]
}

/** a, b et c */
export const liste = (mots: string[]) => new Intl.ListFormat('fr', { type: 'conjunction' }).format(mots)

export const maximum = <T extends { y: number }>(points: T[]) => points.reduce((a, b) => (b.y > a.y ? b : a))
export const minimum = <T extends { y: number }>(points: T[]) => points.reduce((a, b) => (b.y < a.y ? b : a))
export const arrondir = (v: number, decimales = 0) => Number(v.toFixed(decimales))
