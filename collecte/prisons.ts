import { parse } from 'csv-parse/sync'
import { lireFeuilles, type Tableau } from './classeurs.ts'

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const sansAccent = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
/** « octobre » ou « aout » : 10, 08 */
function numeroMois(nom: string): string | undefined {
  const i = MOIS.findIndex((m) => sansAccent(m) === sansAccent(nom.toLowerCase()))
  return i < 0 ? undefined : String(i + 1).padStart(2, '0')
}
const adresses = (jeu: unknown) => (((jeu ?? {}) as { resources?: { url: string }[] }).resources ?? []).map((r) => r.url)
const plusRecent = <T extends { mois: string }>(liste: T[], quoi: string): T => {
  if (!liste.length) throw new Error(`${quoi} : fichier introuvable`)
  return liste.reduce((a, b) => (b.mois > a.mois ? b : a))
}

/** Le titre ne donne pas toujours l'année : la date est à la fin de l'adresse, en JJMMAAAA. */
export function choisirDensites(jeu: unknown): string {
  const dates = adresses(jeu).flatMap((url) => {
    const [, , mois, annee] = /\/statistique-etablissements-(?:personnes-ecrouees-)?(\d\d)(\d\d)(\d{4})\.xlsx$/.exec(url) ?? []
    return annee ? [{ url, mois: `${annee}-${mois}` }] : []
  })
  return plusRecent(dates, 'prisons').url
}
export function choisirInfractions(jeu: unknown): { mois: string; url: string } {
  const listes = adresses(jeu).flatMap((url) => {
    const [, nom, annee] = /\/liste-natinf-([^\d/]+?)-?(\d{4})\.csv$/.exec(url) ?? []
    const mois = nom && numeroMois(nom)
    return mois ? [{ mois: `${annee}-${mois}`, url }] : []
  })
  return plusRecent(listes, 'infractions')
}

export interface Densites {
  /** 2026-09 : la situation est celle du premier jour du mois. */
  date: string
  detenus: number
  places: number
  /** Ceux qui dépassent 120 % d'occupation. */
  quartiers: { nom: string; places: number; detenus: number }[]
}

function lireTableau(feuille: Tableau, colonnes: string[]): { date: string; lignes: unknown[][] } {
  const [, mois, annee] = feuille.map((l) => /^Effectifs actualisés au 1er (\S+) (\d{4})$/.exec(String(l[0]).trim())).find(Boolean) ?? []
  const numero = mois && numeroMois(mois)
  if (!numero) throw new Error('prisons : date introuvable')
  const debut = feuille.findIndex((l) => colonnes.every((c) => l.includes(c)))
  if (debut < 0) throw new Error(`prisons : colonnes ${colonnes.join(', ')} introuvables`)
  const rangs = colonnes.map((c) => feuille[debut]!.indexOf(c))
  return { date: `${annee}-${numero}`, lignes: feuille.slice(debut + 1).map((l) => rangs.map((r) => l[r])) }
}

export function lireDensites(classeur: Buffer): Densites {
  const feuilles = lireFeuilles(classeur, ['Tab6', 'Tab24'])
  const ensemble = lireTableau(feuilles.Tab6!, ['Niveau', 'Capacité opérationnelle', 'Ecroués détenus'])
  const detail = lireTableau(feuilles.Tab24!, ['Etablissement', 'Capacité opérationnelle', 'Détenus'])
  if (ensemble.date !== detail.date) throw new Error('prisons : les feuilles ne sont pas du même mois')
  const [, places, detenus] = ensemble.lignes.find((l) => l[0] === 'Total France entière') ?? []
  if (typeof places !== 'number' || typeof detenus !== 'number') throw new Error('prisons : total absent')
  const quartiers = detail.lignes.flatMap(([nom, places, detenus]) => {
    if (typeof nom !== 'string') return []
    if (typeof places !== 'number' || typeof detenus !== 'number') throw new Error(`prisons : nombre illisible « ${String(typeof places === 'number' ? detenus : places)} » (${nom})`)
    return places > 0 ? [{ nom: nom.trim(), places, detenus }] : []
  })
  const annonces = feuilles.Tab24!.map((l) => /^Au total, ([\d\s]+) détenus/.exec(String(l[0]))?.[1]).find(Boolean)
  if (Number(annonces?.replace(/\s/g, '')) !== quartiers.reduce((s, q) => s + q.detenus, 0)) throw new Error('prisons : le total annoncé ne correspond pas au détail')
  return { date: ensemble.date, detenus, places, quartiers }
}

/** Le fichier est en capitales, sans accents. */
const PRISONS: Record<string, string> = {
  NIMES: 'Nîmes', BEZIERS: 'Béziers', EVREUX: 'Évreux', BESANCON: 'Besançon', BETHUNE: 'Béthune', PERIGUEUX: 'Périgueux', ANGOULEME: 'Angoulême', CHATEAUROUX: 'Châteauroux',
  CHAMBERY: 'Chambéry', 'FLEURY MEROGIS': 'Fleury-Mérogis', 'BOIS D ARCY': "Bois-d'Arcy", 'PARIS LA SANTE': 'Paris (la Santé)', 'MEAUX CHAUCONIN NEUFMONTIERS': 'Meaux',
  'VILLENEUVE LES MAGUELONE': 'Villeneuve-lès-Maguelone', 'LILLE ANNOEULLIN': 'Lille-Annœullin', 'SEINE SAINT DENIS': 'Villepinte (Seine-Saint-Denis)',
  'TOULOUSE SEYSSES': 'Toulouse', 'BORDEAUX GRADIGNAN': 'Bordeaux', 'ST QUENTIN FALLAVIER': 'Saint-Quentin-Fallavier',
  MAJICAVO: 'Majicavo (Mayotte)', 'FAAA NUUTANIA': "Faa'a (Polynésie française)", 'BAIE MAHAULT': 'Baie-Mahault (Guadeloupe)', 'BASSE TERRE': 'Basse-Terre (Guadeloupe)',
  'REMIRE MONTJOLY': 'Remire-Montjoly (Guyane)', DUCOS: 'Ducos (Martinique)', NOUMEA: 'Nouméa (Nouvelle-Calédonie)', 'ST DENIS': 'Saint-Denis (La Réunion)', 'ST PIERRE': 'Saint-Pierre (La Réunion)',
}
const PETITS_MOTS = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'en', 'sur', 'lès', 'et'])

/** « MA ST BRIEUC » : Saint-Brieuc. Un nom non prévu perd ses accents, pas sa lisibilité. */
export function nommerPrison(brut: string): string {
  const nom = brut.replace(/\s+/g, ' ').trim().replace(/^(MA|CP|CD|MC|CSL|CNE|CPA|EPM|SAS) /, '')
  if (PRISONS[nom]) return PRISONS[nom]
  const ville = (v: string) => v.split(' ').map((m, i) => (m === 'st' ? 'Saint' : m === 'ste' ? 'Sainte' : i > 0 && PETITS_MOTS.has(m) ? m : m[0]!.toUpperCase() + m.slice(1))).join('-').replace(/^(Le|La|Les)-/, '$1 ')
  return nom.toLowerCase().split(' - ').map(ville).join(' - ')
}

const FAMILLES: [motif: RegExp, famille: string][] = [[/^Délit/, 'Délits'], [/^Contravention/, 'Contraventions'], [/^Crime$/, 'Crimes'], [/^Infraction civile$/, 'Infractions civiles']]

/** `pigeons` : la liste interdit-elle encore de tirer sur des pigeons vivants ? */
export function compterInfractions(csv: Buffer): { familles: Map<string, number>; pigeons: boolean } {
  const lignes = parse(new TextDecoder('windows-1252').decode(csv), { columns: true, skip_empty_lines: true, delimiter: ';' }) as Record<string, string>[]
  const familles = new Map(FAMILLES.map(([, f]) => [f, 0]))
  for (const l of lignes) {
    const nature = l["Nature de l'infraction"]
    const famille = FAMILLES.find(([motif]) => nature !== undefined && motif.test(nature))?.[1]
    if (!famille) throw new Error(`infractions : nature inconnue « ${nature} »`)
    familles.set(famille, familles.get(famille)! + 1)
  }
  if (!lignes.length) throw new Error('infractions : fichier vide')
  return { familles, pigeons: lignes.some((l) => /TIR AUX PIGEONS VIVANTS/.test(l["Qualification de l'infraction"] ?? '')) }
}
