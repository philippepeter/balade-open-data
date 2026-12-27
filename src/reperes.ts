import type { Point, Question } from './modele.ts'

const PAS_ANNEES = [1, 2, 5, 10, 20, 50]

/** Repères de l'axe du temps : heures rondes, ou débuts d'années rondes, chacun une seule fois. */
export function reperesTemps(xs: string[], largeur: number): string[] {
  const etroit = largeur < 500
  const max = etroit ? 4 : 8
  if (xs.every((x) => /^\d\d:\d\d$/.test(x))) return xs.filter((_, i) => i % (etroit ? 12 : 6) === 0)
  const debuts = xs.filter((x) => /^\d{4}(-T1|-01)?$/.test(x))
  if (debuts.length < 2) {
    const premiers = xs.filter((x, i) => xs.findIndex((y) => y.slice(0, 4) === x.slice(0, 4)) === i)
    return premiers.filter((_, i) => i % Math.ceil(premiers.length / max) === 0)
  }
  for (const pas of PAS_ANNEES) {
    const retenus = debuts.filter((x) => Number(x.slice(0, 4)) % pas === 0)
    if (retenus.length >= 2 && retenus.length <= max) return retenus
  }
  return debuts.filter((_, i) => i % Math.ceil(debuts.length / max) === 0)
}

/** Années écrites sous des colonnes, une par an : autant que la largeur le permet, sur des années rondes. */
export function reperesAnnees(annees: string[], largeur: number): string[] {
  const serre = annees.length / Math.max(4, Math.floor(largeur / 80))
  const pas = PAS_ANNEES.find((p) => p >= serre) ?? 100
  return annees.filter((a) => Number(a) % pas === 0)
}

/** Nom d'un repère sous l'axe : l'année d'une date, l'heure ronde, ou le mot entier. */
export const nommerRepere = (x: string) => (/^\d\d:\d\d$/.test(x) ? `${Number(x.slice(0, 2))} h` : /^\d{4}-/.test(x) ? x.slice(0, 4) : x)

/** Axes dont les noms sont trop longs pour tenir sous des colonnes. */
const HORIZONTALES = new Set(['Filière', 'Département', 'Ville', 'Type de logement', 'Secteur', 'Catégorie', 'Statut', 'Domaine', 'Pays', 'Famille de produits', 'Décennie', 'Cause', 'Famille de médicaments', 'Privation', 'Lieu', 'Milieu', 'Discipline', 'Usage', 'Embarcation', 'Occupation', 'Espèce', 'Catastrophe', 'Culture', 'Aliment', 'Usager', 'Destination', 'Ligne', 'Activité', 'Taille', 'Type de friche'])
export const estHorizontal = (g: Question['graphique']) => g.type === 'barres' && HORIZONTALES.has(g.axeX)

export const seriesDe = (points: Point[]) => [...new Set(points.map((p) => p.serie).filter((s) => s !== undefined))]

export const HAUTEUR_LIGNE = 32
export const HAUTEUR_GROUPE = 54

/** Hauteur à réserver avant le dessin, pour que la page ne bouge pas. */
export function hauteurBarres(g: Question['graphique'], points: Point[]): number | undefined {
  if (!estHorizontal(g)) return undefined
  const lignes = new Set(points.map((p) => p.x)).size + (g.coupure ? 1 : 0)
  return 24 + lignes * (seriesDe(points).length > 1 ? HAUTEUR_GROUPE : HAUTEUR_LIGNE)
}
