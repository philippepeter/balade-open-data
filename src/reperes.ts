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
const HORIZONTALES = new Set(['Filière', 'Département', 'Ville', 'Type de logement', 'Secteur', 'Catégorie', 'Statut', 'Domaine', 'Pays', 'Famille de produits', 'Décennie', 'Cause', 'Famille de médicaments', 'Privation', 'Lieu', 'Milieu', 'Discipline', 'Usage', 'Embarcation', 'Occupation', 'Espèce', 'Catastrophe', 'Culture', 'Aliment', 'Usager', 'Destination', 'Ligne', 'Activité', 'Taille', 'Type de friche', 'Mandat', 'Métier', 'Ressource', "Tranche d'âge", 'Nombre de listes', "Voix d'avance", 'Prison', 'Motif', "Motif d'appel", 'Famille', 'Sortie', 'Musée', 'Période', 'Propriétaire', 'Sport', 'Équipement', 'Logement', 'Origine', 'Mesure'])
export const estHorizontal = (g: Question['graphique']) => g.type === 'barres' && HORIZONTALES.has(g.axeX)

export const seriesDe = (points: Point[]) => [...new Set(points.map((p) => p.serie).filter((s) => s !== undefined))]

const HAUTEUR_LIGNE = 32
const HAUTEUR_GROUPE = 54
/** Largeur d'un graphique sur un téléphone de 360 px, et sur un ordinateur. */
export const LARGEURS = { etroite: 284, large: 700 }

const largeurDe = (mot: string) => [...mot].reduce((l, c) => l + (c === '–' ? 14 : /\p{Lu}/u.test(c) ? 8.8 : 6.6), 0)
/** Nombre de lignes qu'un nom occupera, coupé entre ses mots. */
function lignesDe(nom: string, place: number): number {
  let [lignes, reste] = [1, 0]
  for (const mot of nom.split(/(?<=[ -])/)) {
    if (reste && reste + largeurDe(mot.trimEnd()) > place) [lignes, reste] = [lignes + 1, 0]
    reste += largeurDe(mot)
  }
  return lignes
}

/** Place des noms à gauche, et hauteur d'une barre : elles s'écartent quand un nom occupe trois lignes. */
export function tailleBarres(noms: string[], largeur: number, groupe: boolean): { marge: number; hauteur: number } {
  const marge = Math.min(largeur * 0.43, 26 + 7.2 * Math.max(...noms.map((n) => n.length)))
  const lignes = Math.max(...noms.map((n) => lignesDe(n, marge - 14)))
  return { marge, hauteur: groupe ? HAUTEUR_GROUPE : Math.max(HAUTEUR_LIGNE, 4 + 14 * lignes) }
}

/** Hauteur à réserver avant le dessin, pour que la page ne bouge pas. */
export function hauteurBarres(g: Question['graphique'], points: Point[], largeur: number): number | undefined {
  if (!estHorizontal(g)) return undefined
  const noms = [...new Set(points.map((p) => p.x))]
  return 24 + (noms.length + (g.coupure ? 1 : 0)) * tailleBarres(noms, largeur, seriesDe(points).length > 1).hauteur
}

const MOIS_COURTS: Record<string, string> = { Janvier: 'Janv.', Février: 'Févr.', Avril: 'Avr.', Juillet: 'Juil.', Septembre: 'Sept.', Octobre: 'Oct.', Novembre: 'Nov.', Décembre: 'Déc.' }
/** Le nom sous une barre ; douze mois tiennent côte à côte une fois abrégés. */
export const nommerBarre = (nom: string, largeur: number, barres: number) => (barres !== 12 ? nom : largeur < 500 ? nom.slice(0, 1) : (MOIS_COURTS[nom] ?? nom))
