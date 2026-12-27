import { chercher } from '../src/communes.ts'
import type { CommunesElections } from '../src/elections.ts'
import { lireNombre } from '../src/format.ts'
import { exigerDepartements, nomDepartement } from './organismes.ts'
import { arrondir } from './phrases.ts'

export interface Bureaux {
  inscrits: number
  votants: number
  /** null quand ils sont comptés avec les nuls. */
  blancs: number | null
  nuls: number
}
export interface Scrutin {
  /** pres, legi, euro ou muni */
  type: string
  annee: string
  tour: 1 | 2
  france: Bureaux
  /** Des bureaux comptent les blancs à part, d'autres non : le total des blancs serait faux. */
  blancsPartiels: boolean
  communes: Map<string, Bureaux & { nom: string }>
}
export interface Duel {
  /** Nombre de listes au premier tour. */
  listes: number
  /** Tour qui a décidé. */
  tour: 1 | 2
  /** Voix d'avance de la première liste ; null si elle était seule, ou si personne n'a été élu. */
  ecart: number | null
}
export interface Listes {
  annee: string
  communes: Map<string, Duel>
}

/** Aucune colonne de nom, de nuance ou de liste. */
export const COLONNES_VOTES = ['id_election', 'code_commune', 'libelle_commune', 'inscrits', 'votants', 'blancs', 'nuls']
export const COLONNES_LISTES = ['id_election', 'code_commune', 'no_panneau', 'voix']
const SUIVIES = /^(\d{4})_(pres|legi|euro|muni)_t([12])$/
/** Un fichier complet compte près de 35 000 communes. */
const COMMUNES_MIN = 30_000

function entier(ligne: Record<string, string>, colonne: string): number {
  const v = lireNombre(ligne[colonne])
  if (v === null) throw new Error(`élections : ${colonne} illisible « ${ligne[colonne]} » (${ligne.id_election}, ${ligne.code_commune})`)
  return v
}
const vide = (): Bureaux => ({ inscrits: 0, votants: 0, blancs: 0, nuls: 0 })
function ajouter(total: Bureaux, b: Bureaux) {
  total.inscrits += b.inscrits
  total.votants += b.votants
  total.nuls += b.nuls
  total.blancs = total.blancs === null || b.blancs === null ? null : total.blancs + b.blancs
}

/** Une ligne par bureau de vote et par élection depuis 1999, additionnées par commune. Clé : « 2022_pres_t1 ». */
export async function compterVotes(lignes: AsyncIterable<Record<string, string>>): Promise<Map<string, Scrutin>> {
  const scrutins = new Map<string, Scrutin>()
  let [courante, scrutin]: [string, Scrutin | undefined] = ['', undefined]
  for await (const l of lignes) {
    const id = l.id_election!
    if (id !== courante) {
      courante = id
      const [, annee, type, tour] = SUIVIES.exec(id) ?? []
      scrutin = type ? (scrutins.get(id) ?? { type, annee: annee!, tour: Number(tour) as 1 | 2, france: vide(), blancsPartiels: false, communes: new Map() }) : undefined
      if (scrutin) scrutins.set(id, scrutin)
    }
    if (!scrutin) continue
    const bureau = { inscrits: entier(l, 'inscrits'), votants: entier(l, 'votants'), blancs: l.blancs === '' ? null : entier(l, 'blancs'), nuls: entier(l, 'nuls') }
    if (scrutin.communes.size && (scrutin.france.blancs === null) !== (bureau.blancs === null)) scrutin.blancsPartiels = true
    ajouter(scrutin.france, bureau)
    let commune = scrutin.communes.get(l.code_commune!)
    if (!commune) scrutin.communes.set(l.code_commune!, (commune = { nom: l.libelle_commune!, ...vide() }))
    ajouter(commune, bureau)
  }
  return scrutins
}

/** Écarte les élections dont le fichier ne contient qu'une partie des communes : 2008, ou un dépôt en cours. */
export const retenir = (scrutins: Map<string, Scrutin>, minimum = COMMUNES_MIN) => new Map([...scrutins].filter(([, s]) => s.communes.size >= minimum))

export const scrutinsDe = (scrutins: Map<string, Scrutin>, type: string, tour: 1 | 2): Scrutin[] =>
  [...scrutins.values()].filter((s) => s.type === type && s.tour === tour).sort((a, b) => a.annee.localeCompare(b.annee))
export function dernier(scrutins: Map<string, Scrutin>, type: string, tour: 1 | 2): Scrutin {
  const s = scrutinsDe(scrutins, type, tour).at(-1)
  if (!s) throw new Error(`élections : aucune élection « ${type} » complète`)
  return s
}

/** Le code du département change d'une élection à l'autre outre-mer, pas celui de la commune. Hors des 101 départements : rien. */
export function departementDe(commune: string): string | undefined {
  const code = commune.slice(0, commune.startsWith('97') ? 3 : 2)
  return nomDepartement(code) ? code : undefined
}

/** Voix par liste, d'après leur numéro ; undefined dès qu'une liste n'en a pas. */
type Voix = Map<string, number> | undefined

function comparer(premier: Voix, second: Voix): Duel | undefined {
  if (!premier) return undefined
  const decisif = second ?? premier
  const [a, b] = [...decisif.values()].sort((x, y) => y - x)
  const majorite = second || 2 * a! > [...decisif.values()].reduce((s, v) => s + v, 0)
  return { listes: premier.size, tour: second ? 2 : 1, ecart: b === undefined || !majorite ? null : a! - b }
}

/** Le fichier fait 2,4 Go et commence par les élections les plus récentes : on s'arrête après les dernières municipales. */
export async function compterListes(lignes: AsyncIterable<Record<string, string>>): Promise<Listes> {
  const tours: Record<string, Map<string, Voix>> = {}
  let annee: string | undefined
  for await (const l of lignes) {
    const [, an, tour] = /^(\d{4})_muni_t([12])$/.exec(l.id_election!) ?? []
    if (!tour || (annee && an !== annee)) {
      if (tours[1] && tours[2]) break
      continue
    }
    annee = an!
    const commune = l.code_commune!
    if (!departementDe(commune)) continue
    const communes = (tours[tour] ??= new Map())
    if (!communes.has(commune)) communes.set(commune, new Map())
    if (!l.no_panneau) communes.set(commune, undefined)
    const voix = communes.get(commune)
    voix?.set(l.no_panneau!, (voix.get(l.no_panneau!) ?? 0) + entier(l, 'voix'))
  }
  if (!annee || !tours[1] || !tours[2]) throw new Error('élections : listes des municipales introuvables')
  const duels = [...tours[1]].flatMap(([commune, premier]) => {
    if (tours[2]!.has(commune) && !tours[2]!.get(commune)) return []
    const duel = comparer(premier, tours[2]!.get(commune))
    return duel ? [[commune, duel] as const] : []
  })
  return { annee, communes: new Map(duels) }
}

/** null quand les nombres du fichier ne peuvent pas être vrais : une commune y a plus de votants que d'inscrits, une autre aucun votant mais des votes. */
const participation = ({ inscrits, votants, blancs, nuls }: Bureaux): number | null =>
  inscrits > 0 && votants > 0 && votants <= inscrits && nuls >= 0 && votants >= nuls + (blancs ?? 0) ? arrondir((100 * votants) / inscrits, 2) : null

/** Un écart d'inscrits plus grand en quelques années vient presque toujours d'une fusion ou d'une scission. */
const PERIMETRE = 1.35
const memeCommune = (a: Bureaux, b: Bureaux) => a.inscrits <= PERIMETRE * b.inscrits && b.inscrits <= PERIMETRE * a.inscrits

/** Un fichier par département. */
export function regrouperElections(municipales: Scrutin, presidentielle: Scrutin, duels: Map<string, Duel>): Record<string, CommunesElections> {
  const france = arrondir((100 * municipales.france.votants) / municipales.france.inscrits, 2)
  const fichiers: Record<string, CommunesElections> = {}
  const fichier = (code: string) => {
    const departement = departementDe(code)
    return departement && (fichiers[`elections/${departement}`] ??= { departement: nomDepartement(departement)!, municipales: municipales.annee, presidentielle: presidentielle.annee, france, communes: {} })
  }
  for (const [code, votes] of municipales.communes) {
    const [ou, duel, avant] = [fichier(code), duels.get(code), presidentielle.communes.get(code)]
    if (ou && duel) ou.communes[code] = { nom: votes.nom, ...duel, participation: participation(votes), presidentielle: avant && memeCommune(votes, avant) ? participation(avant) : null }
  }
  exigerDepartements(Object.values(fichiers).map((f) => f.departement), 'élections par commune')
  // Sans liste candidate, ou fusionnée depuis : on la garde, sauf si une autre commune porte maintenant son nom.
  for (const [code, avant] of presidentielle.communes) {
    const ou = fichier(code)
    if (ou && !ou.communes[code] && !chercher(ou, avant.nom)) ou.communes[code] = { nom: avant.nom, listes: 0, tour: 1, ecart: null, participation: null, presidentielle: participation(avant) }
  }
  return fichiers
}
