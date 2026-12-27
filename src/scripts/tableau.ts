import { lirePeriode, lireValeur } from '../format.ts'
import type { Point, Question } from '../modele.ts'
import { seriesDe } from '../reperes.ts'

/** Les lignes du tableau de chiffres : période, série s'il y en a plusieurs, valeur. */
export function lignesTableau(points: Point[], graphique: Question['graphique'], avecSerie = seriesDe(points).length > 1): HTMLTableRowElement[] {
  return points.map((p) => {
    const tr = document.createElement('tr')
    tr.insertCell().textContent = lirePeriode(p.x)
    if (avecSerie) tr.insertCell().textContent = p.serie ?? ''
    tr.insertCell().textContent = lireValeur(p, graphique)
    return tr
  })
}
