import { normaliser, type Prenoms, type Suite } from '../src/prenoms.ts'
import { melodi, type Observation } from './lecteurs.ts'
import { telecharger } from './moteur.ts'

/** Prénoms retenus par an et par sexe. */
export const RANGS = 100
const PAR_REQUETE = 15

/** Clé de l'Insee (« LEA_1 ») → écriture (« Léa »). Le numéro distingue Léa de Lea. */
export type Ecritures = Map<string, string>

/** L'Insee n'accentue pas les majuscules. */
const CAPITALES = new Set(['Edouard', 'Eliane', 'Elie', 'Elisabeth', 'Elise', 'Elodie', 'Emeline', 'Emile', 'Emilie', 'Emilien', 'Emilienne', 'Eric', 'Etienne', 'Evelyne'])

interface ReponseEcritures {
  range?: { concept: { code: string }; values: { code: string; label: { fr?: string } }[] }[]
}
export function lireEcritures(reponse: unknown): Ecritures {
  const { range = [] } = (reponse ?? {}) as ReponseEcritures
  const valeurs = range.find((r) => r.concept.code === 'FIRST_NAME')?.values ?? []
  if (!valeurs.length) throw new Error('écriture des prénoms : liste absente')
  return new Map(valeurs.flatMap(({ code, label: { fr } }) => (fr ? [[code, CAPITALES.has(fr) ? `É${fr.slice(1)}` : fr] as const] : [])))
}

const total = (annees: Map<number, number>) => [...annees.values()].reduce((s, y) => s + y, 0)

function enSuite(annees: Map<number, number>): Suite {
  const suite: Suite = []
  for (const [annee, y] of [...annees].sort((a, b) => a[0] - b[0])) {
    const bloc = suite.at(-1)
    if (bloc && bloc[0] + bloc[1].length === annee) bloc[1].push(y)
    else suite.push([annee, [y]])
  }
  return suite
}

/** Une entrée par prénom, quels que soient ses accents : l'écriture la plus donnée l'emporte. */
export function rangerPrenoms(observations: Observation[], ecritures: Ecritures): Prenoms {
  const parEcriture = new Map<string, { nom: string; sexe: 'F' | 'M'; annees: Map<number, number> }>()
  const annees = new Set<number>()
  for (const { dims, y } of observations) {
    if (y === null) continue
    const nom = ecritures.get(dims.FIRST_NAME!)
    if (!nom) throw new Error(`écriture inconnue : ${dims.FIRST_NAME}`)
    const [sexe, annee] = [dims.SEX as 'F' | 'M', Number(dims.TIME_PERIOD)]
    const cle = `${sexe} ${nom}`
    if (!parEcriture.has(cle)) parEcriture.set(cle, { nom, sexe, annees: new Map() })
    parEcriture.get(cle)!.annees.set(annee, y)
    annees.add(annee)
  }
  const noms: Prenoms['noms'] = {}
  const tries = [...parEcriture.values()].sort((a, b) => total(b.annees) - total(a.annees))
  const retenus = new Map<string, string>()
  for (const { nom, sexe, annees: a } of tries) {
    const cle = normaliser(nom)
    if (!retenus.has(cle)) retenus.set(cle, nom)
    const entree = (noms[retenus.get(cle)!] ??= {})
    entree[sexe] ??= enSuite(a)
  }
  return { debut: Math.min(...annees), fin: Math.max(...annees), rangs: RANGS, noms }
}

/** Les 100 premiers prénoms de chaque année, pour les filles et pour les garçons. */
export async function telechargerPrenoms(): Promise<Prenoms> {
  const rangs = Array.from({ length: RANGS }, (_, i) => String(i + 1))
  const observations: Observation[] = []
  for (let i = 0; i < RANGS; i += PAR_REQUETE) {
    observations.push(...(await melodi('DS_PRENOM', { GEO: 'FRANCE-F', RANK: rangs.slice(i, i + PAR_REQUETE) })))
  }
  const annees = new Set(observations.map((o) => o.dims.TIME_PERIOD)).size
  if (observations.length < 2 * RANGS * annees) throw new Error(`prénoms : ${observations.length} lignes pour ${annees} années`)
  return rangerPrenoms(observations, lireEcritures(await (await telecharger('https://api.insee.fr/melodi/range/DS_PRENOM')).json()))
}
