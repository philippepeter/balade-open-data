import { parse } from 'csv-parse/sync'

const normaliser = (s: string) => s.replace(/\s+/g, ' ').trim()

interface Feuille {
  annee: string
  /** Une ligne par service de secours ; Paris et Marseille, tenus par des militaires, en font partie. */
  services: { code: string; nom: string; valeurs: Record<string, string> }[]
}

function lire(csv: Buffer): Feuille {
  const [entete, ...lignes] = parse(new TextDecoder('windows-1252').decode(csv), { delimiter: ';', skip_empty_lines: true, relax_column_count: true }) as string[][]
  const noms = (entete ?? []).map(normaliser)
  const [iAnnee, iCode, iNom] = ['Année', 'Numéro', 'Département'].map((n) => noms.indexOf(n)) as [number, number, number]
  if (iAnnee < 0 || iCode < 0 || iNom < 0) throw new Error('pompiers : en-tête inconnu')
  const services = lignes.filter((l) => l[iNom]?.trim()).map((l) => ({ code: l[iCode]!.trim().toUpperCase(), nom: l[iNom]!.trim(), valeurs: Object.fromEntries(noms.map((n, i) => [n, l[i] ?? ''])) }))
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
interface IncendiesParService {
  annee: string
  services: { code: string; nom: string; n: number | null }[]
}
export function compterIncendies(csv: Buffer): IncendiesParService {
  const { annee, services } = lire(csv)
  return { annee, services: services.map((s) => ({ code: s.code, nom: s.nom, n: nombre(s, 'Incendies') })) }
}

/** Au-delà de cette part des incendies d'une année, un absent fausserait le total. */
const PART_MAX = 0.02
/** Compare les années entre elles : un département sans ligne, ou sans chiffre, est nommé ; un grand arrête la collecte. */
export function reperer(annees: IncendiesParService[]): Incendies[] {
  const somme = (services: IncendiesParService['services']) => services.reduce((s, x) => s + (x.n ?? 0), 0)
  const connus = new Map<string, { nom: string; part: number }>()
  for (const { services } of annees) {
    const total = somme(services)
    for (const { code, nom, n } of services) connus.set(code, { nom, part: Math.max(connus.get(code)?.part ?? 0, (n ?? 0) / total) })
  }
  return annees.map(({ annee, services }) => {
    const presents = new Set(services.filter((s) => s.n !== null).map((s) => s.code))
    const absents = [...connus].filter(([code]) => !presents.has(code)).map(([, c]) => c)
    const grand = absents.find((c) => c.part > PART_MAX)
    if (grand) throw new Error(`pompiers : incendies absents, ${grand.nom} en ${annee}`)
    return { annee, incendies: somme(services), absents: absents.map((c) => c.nom).sort((a, b) => a.localeCompare(b, 'fr')) }
  })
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
/** null quand un service n'a pas tout donné : ses interventions manqueraient au total. */
export function compterInterventions(csv: Buffer): Interventions | null {
  const { annee, services } = lire(csv)
  const utiles = [...new Set(['Total interventions', ...TOTAUX, ...Object.values(MOTIFS).flat()])]
  if (services.some((s) => utiles.some((c) => nombre(s, c) === null))) return null
  const somme = (colonne: string) => services.reduce((s, x) => s + nombre(x, colonne)!, 0)
  const total = somme('Total interventions')
  if (TOTAUX.reduce((s, c) => s + somme(c), 0) !== total) throw new Error('pompiers : le total ne correspond pas au détail')
  const motifs = new Map(Object.entries(MOTIFS).map(([nom, colonnes]) => [nom, colonnes.reduce((s, c) => s + somme(c), 0)]))
  const autres = total - [...motifs.values()].reduce((s, n) => s + n, 0)
  if (autres < 0) throw new Error('pompiers : le détail dépasse le total')
  return { annee, total, motifs: motifs.set('Autres', autres), guepes: somme('Hyménoptères') }
}

/** La dernière année où tous les services ont tout donné. */
export function dernieresInterventions(fichiers: Buffer[]): Interventions {
  const attendus = Math.max(...fichiers.map((f) => lire(f).services.length))
  for (const f of fichiers.toReversed()) {
    const compte = lire(f).services.length === attendus ? compterInterventions(f) : null
    if (compte) return compte
  }
  throw new Error('pompiers : aucune année complète')
}
