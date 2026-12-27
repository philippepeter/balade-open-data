import { parse } from 'csv-parse/sync'

const normaliser = (s: string) => s.replace(/\s+/g, ' ').trim()

interface Feuille {
  annee: string
  /** Une ligne par service de secours ; Paris et Marseille, tenus par des militaires, en font partie. */
  services: { nom: string; valeurs: Record<string, string> }[]
}

function lire(csv: Buffer): Feuille {
  const [entete, ...lignes] = parse(new TextDecoder('windows-1252').decode(csv), { delimiter: ';', skip_empty_lines: true, relax_column_count: true }) as string[][]
  const noms = (entete ?? []).map(normaliser)
  const [iAnnee, iNom] = [noms.indexOf('Année'), noms.indexOf('Département')]
  if (iAnnee < 0 || iNom < 0) throw new Error('pompiers : en-tête inconnu')
  const services = lignes.filter((l) => l[iNom]?.trim()).map((l) => ({ nom: l[iNom]!.trim(), valeurs: Object.fromEntries(noms.map((n, i) => [n, l[i] ?? ''])) }))
  const annees = new Set(services.map((s) => s.valeurs['Année']))
  if (annees.size !== 1) throw new Error(`pompiers : ${annees.size} années dans un même fichier`)
  return { annee: [...annees][0]!, services }
}

/** Le séparateur de milliers a été remplacé par un point d'interrogation dans ces fichiers. */
function nombre({ nom, valeurs }: Feuille['services'][number], colonne: string): number | null {
  const brut = valeurs[colonne]
  if (brut === undefined) throw new Error(`pompiers : colonne ${colonne} absente`)
  if (['', '..', 'N.C.'].includes(brut.trim())) return null
  const n = Number(brut.replace(/[\s?\u00a0\u202f]/g, ''))
  if (!Number.isInteger(n)) throw new Error(`pompiers : ${colonne} illisible « ${brut} » (${nom})`)
  return n
}

export interface Incendies {
  annee: string
  incendies: number
  /** Départements qui n'ont pas donné leur chiffre. */
  absents: string[]
}
export function compterIncendies(csv: Buffer): Incendies {
  const { annee, services } = lire(csv)
  const nombres = services.map((s) => ({ nom: s.nom, n: nombre(s, 'Incendies') }))
  return { annee, incendies: nombres.reduce((s, x) => s + (x.n ?? 0), 0), absents: nombres.filter((x) => x.n === null).map((x) => x.nom) }
}

const TOTAUX = ['Incendies', 'Secours à personne', 'Accidents de circulation', 'Risques technologiques', 'Opérations diverses']
const MOTIFS: Record<string, string[]> = {
  'Malaises, accidents et blessures': ['Secours à victime'],
  'Personnes à relever ou à rechercher': ['Aides à personne'],
  'Accidents de la circulation': ['Accidents de circulation'],
  Incendies: ['Incendies'],
  "Fuites d'eau, inondations, portes à ouvrir": ['Protection des biens'],
  'Gaz, odeurs, électricité': ['Risques technologiques'],
  'Animaux et insectes': ["Faits d'animaux (hors hyménoptères)", 'Hyménoptères'],
}

export interface Interventions {
  annee: string
  total: number
  motifs: Map<string, number>
  /** Guêpes, frelons, abeilles. */
  guepes: number
}
export function compterInterventions(csv: Buffer): Interventions {
  const { annee, services } = lire(csv)
  const somme = (colonne: string) => services.reduce((s, x) => {
    const n = nombre(x, colonne)
    if (n === null) throw new Error(`pompiers : ${colonne} absent (${x.nom})`)
    return s + n
  }, 0)
  const total = somme('Total interventions')
  if (TOTAUX.reduce((s, c) => s + somme(c), 0) !== total) throw new Error('pompiers : le total ne correspond pas au détail')
  const motifs = new Map(Object.entries(MOTIFS).map(([nom, colonnes]) => [nom, colonnes.reduce((s, c) => s + somme(c), 0)]))
  const autres = total - [...motifs.values()].reduce((s, n) => s + n, 0)
  if (autres < 0) throw new Error('pompiers : le détail dépasse le total')
  return { annee, total, motifs: motifs.set('Autres', autres), guepes: somme('Hyménoptères') }
}
