import { nombre, typo } from './format.ts'

export interface CommuneSorties {
  nom: string
  /** Nombre d'équipements par type de l'Insee ; un type absent n'est pas écrit. */
  lieux: Record<string, number>
  /** Absent quand la base n'en rattache aucun à la commune. */
  monuments?: number
}
/** Les communes d'un département, par code. */
export interface CommunesSorties {
  departement: string
  annee: string
  communes: Record<string, CommuneSorties>
}

/** Les lieux nommés dans la phrase, dans cet ordre. */
const LIEUX: [type: string, un: string, plusieurs: string][] = [
  ['F303', 'cinéma', 'cinémas'], ['F315', 'salle de spectacle', 'salles de spectacle'], ['F312', "lieu d'exposition", "lieux d'exposition"], ['F305', 'conservatoire', 'conservatoires'],
  ['F307', 'bibliothèque', 'bibliothèques'], ['F101', 'piscine', 'piscines'], ['F110', 'patinoire', 'patinoires'], ['F201', 'baignade aménagée', 'baignades aménagées'], ['F105', 'domaine skiable', 'domaines skiables'],
  ['F202', 'port de plaisance', 'ports de plaisance'], ['F119', 'bowling', 'bowlings'], ['F108', 'golf', 'golfs'], ['F106', 'centre équestre', 'centres équestres'], ['F130', 'skatepark', 'skateparks'],
  ['F313', 'site ou lieu de patrimoine', 'sites ou lieux de patrimoine'], ['F314', "service d'archives", "services d'archives"],
]
const NOMMES = new Set(LIEUX.map(([type]) => type))
const AFFICHES = 6

const compte = (n: number, un: string, plusieurs: string) => `${nombre(n)} ${n > 1 ? plusieurs : un}`
const enumerer = (mots: string[]) => (mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : mots[0]!)

export function raconterSorties({ lieux, monuments }: CommuneSorties, { annee }: Pick<CommunesSorties, 'annee'>): string {
  const presents = LIEUX.flatMap(([type, un, plusieurs]) => (lieux[type] ? [compte(lieux[type], un, plusieurs)] : []))
  const sport = Object.entries(lieux).reduce((s, [type, n]) => s + (NOMMES.has(type) ? 0 : n), 0)
  const mots = [...presents.slice(0, AFFICHES), ...(sport ? [compte(sport, 'terrain, salle ou parcours de sport', 'terrains, salles ou parcours de sport')] : [])]
  const equipements = mots.length
    ? `recense dans cette commune ${presents.length > AFFICHES ? 'notamment ' : ''}${enumerer(mots)}.`
    : 'ne recense aucun équipement de sport, de loisirs ou de culture dans cette commune.'
  const proteges = monuments ? ` ${monuments > 1 ? `${nombre(monuments)} monuments historiques y sont protégés` : '1 monument historique y est protégé'}.` : ''
  return typo(`En ${annee}, l'Insee ${equipements}${proteges}`)
}
