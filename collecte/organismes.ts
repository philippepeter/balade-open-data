import type { Source } from '../src/modele.ts'
import { nomPays } from '../src/noms-pays.ts'
import departements from './departements.json' with { type: 'json' }
import { melodi, type Observation } from './lecteurs.ts'
import { liste, maximum, minimum } from './phrases.ts'

const LICENCE_INSEE = 'Licence Ouverte 2.0'

export const jeuInsee = (jeu: string, nom: string): Source => ({
  nom: `Insee, ${nom}`,
  url: `https://catalogue-donnees.insee.fr/fr/catalogue/recherche/${jeu}`,
  licence: LICENCE_INSEE,
})
export const serieInsee = (id: string, nom: string): Source => ({
  nom: `Insee, ${nom}`,
  url: `https://www.insee.fr/fr/statistiques/serie/${id}`,
  licence: LICENCE_INSEE,
})

export const jeuEurostat = (jeu: string, nom: string): Source => ({
  nom: `Eurostat, ${nom}`,
  url: `https://ec.europa.eu/eurostat/databrowser/view/${jeu}/default/table?lang=fr`,
  licence: 'réutilisation libre avec mention de la source',
})

export const POPULATION = jeuInsee('DS_ESTIMATION_POPULATION', 'estimations de population')

/** Les observations qui ont exactement ces dimensions. */
export const choisir = (observations: Observation[], dims: Record<string, string>) =>
  observations.filter((o) => Object.entries(dims).every(([k, v]) => o.dims[k] === v))

/** L'Insee et Eurostat ne nomment pas la période pareil. */
const periodeDe = ({ dims }: Observation) => dims.TIME_PERIOD ?? dims.time!

/** Une valeur par période, dans l'ordre. Deux valeurs pour une période : la requête est trop large. */
export function parPeriode(observations: Observation[], quoi: string): { x: string; y: number }[] {
  const points = observations
    .filter((o): o is Observation & { y: number } => o.y !== null)
    .map((o) => ({ x: periodeDe(o), y: o.y }))
    .sort((a, b) => a.x.localeCompare(b.x))
  if (!points.length) throw new Error(`${quoi} : aucune valeur`)
  if (new Set(points.map((p) => p.x)).size !== points.length) throw new Error(`${quoi} : plusieurs valeurs pour une même période`)
  return points
}

/** L'année la plus récente qui a une valeur. */
export function derniereAnnee(observations: Observation[], quoi: string): string {
  const annees = observations.filter((o) => o.y !== null).map((o) => o.dims.TIME_PERIOD!)
  if (!annees.length) throw new Error(`${quoi} : aucune valeur`)
  return annees.reduce((a, b) => (b > a ? b : a))
}

/** Les deux dernières années : la nouvelle paraît en janvier. */
export function populationDesDepartements(): Promise<Observation[]> {
  const annee = new Date().getFullYear()
  return melodi('DS_ESTIMATION_POPULATION', { EP_MEASURE: 'POP_JAN_1ST', SEX: '_T', AGE: '_T', TIME_PERIOD: [String(annee - 1), String(annee)] })
}

/** Habitants de chaque département, par code, la dernière année connue. */
export function habitantsParDepartement(population: Observation[]): Map<string, number> {
  const annee = derniereAnnee(population, 'population')
  return new Map(choisir(population, { TIME_PERIOD: annee }).flatMap((o) => (o.dims.GEO!.startsWith('DEP-') && o.y !== null ? [[o.dims.GEO!.slice(4), o.y] as const] : [])))
}

/** Sections de la nomenclature d'activités, en mots courants. */
export const SECTEURS: Record<string, string> = {
  A: 'Agriculture', B: 'Énergie, eau et mines', C: 'Industrie', D: 'Énergie, eau et mines', E: 'Énergie, eau et mines', F: 'Construction',
  G: 'Commerce', H: 'Transports et livraison', I: 'Hôtels et restaurants', J: 'Information et communication', K: 'Banque et assurance', L: 'Immobilier',
  M: 'Conseil et recherche', N: 'Services aux entreprises', O: 'Administration et défense', P: 'Enseignement', Q: 'Santé et action sociale',
  R: 'Arts et loisirs', S: 'Autres services', T: 'Emplois à domicile',
}
/** Total par secteur, du plus grand au plus petit. */
export function parSecteur(observations: Observation[], attendus: string[]): { x: string; y: number }[] {
  const manque = attendus.filter((c) => !observations.some((o) => o.dims.ACTIVITY === c && o.y !== null))
  if (manque.length) throw new Error(`secteurs absents : ${manque.join(', ')}`)
  const totaux = new Map<string, number>()
  for (const { dims, y } of observations) {
    const nom = SECTEURS[dims.ACTIVITY!]
    if (nom && y !== null) totaux.set(nom, (totaux.get(nom) ?? 0) + y)
  }
  return [...totaux].map(([x, y]) => ({ x, y })).sort((a, b) => b.y - a.y)
}

const DEPARTEMENTS: Record<string, string> = departements
export const nomDepartement = (code: string): string | undefined => DEPARTEMENTS[code]
/** Un classement où il manque un département est faux : on garde alors la version précédente. */
export function exigerDepartements(noms: string[], quoi: string, dispenses: string[] = []) {
  const absents = Object.entries(DEPARTEMENTS).filter(([code, nom]) => !dispenses.includes(code) && !noms.includes(nom))
  if (absents.length) throw new Error(`${quoi} : départements absents : ${absents.map(([, nom]) => nom).join(', ')}`)
}

/** « Chiffres de 2024 et 2025 provisoires. », précédé d'une espace ; rien quand tout est définitif. */
export const direProvisoire = (annees: string[]) => (annees.length ? ` Chiffres de ${liste([...new Set(annees)].sort())} provisoires.` : '')
/** Les dernières années, tant que l'Insee les annonce comme provisoires. Une vieille année oubliée sous ce statut ne compte pas. */
export function provisoires(observations: Observation[]): string[] {
  const statuts = Map.groupBy(observations, (o) => o.dims.TIME_PERIOD!)
  const annees = [...statuts.keys()].sort().reverse()
  const definitive = annees.findIndex((a) => !statuts.get(a)!.some((o) => o.dims.OBS_STATUS_FR === 'PROV'))
  return definitive < 0 ? annees : annees.slice(0, definitive)
}

/** Codes d'Eurostat qui ne suivent pas la norme. */
const CODES_EUROSTAT: Record<string, string> = { EL: 'GR', UK: 'GB', XK: 'XKX' }
const UNION = 'EU27_2020'
/** Nom français d'un pays ou de l'Union, par son code chez Eurostat. */
export const nommerGeo = (geo: string) => (geo === UNION ? 'Union européenne' : (nomPays(CODES_EUROSTAT[geo] ?? geo) ?? geo))
/** Avec 40 000 habitants, un seul cas change tout. */
const TROP_PETIT = 'LI'
const VOISINS = ['FR', 'DE', 'ES', 'IT', UNION]
const EXTREMES = 3

export interface Palmares {
  annee: string
  /** Les premiers, les derniers, la France, ses grands voisins et l'Union européenne, du plus haut au plus bas. */
  points: { x: string; y: number }[]
  france: { x: string; y: number }
  haut: { x: string; y: number }
  bas: { x: string; y: number }
  union: number | null
  rang: number
  pays: number
  /** Le chiffre de la France peut encore changer. */
  provisoire: boolean
}

/** En dessous, trop peu de pays ont déjà répondu pour un classement. */
const REPONSES_MIN = 2 / 3
/** La France parmi les pays d'Europe, la dernière année où elle a répondu avec la plupart des autres. */
export function palmares(observations: Observation[], quoi: string): Palmares {
  const pleines = observations.flatMap(({ dims, y }) => (y === null ? [] : [{ geo: dims.geo!, annee: dims.time!, y, provisoire: dims.OBS_FLAG?.includes('p') ?? false }]))
  const parAnnee = Map.groupBy(pleines, (o) => o.annee)
  const complet = Math.max(...[...parAnnee.values()].map((l) => l.length))
  const annee = [...parAnnee].filter(([, l]) => l.some((o) => o.geo === 'FR') && l.length >= REPONSES_MIN * complet).map(([a]) => a).sort().at(-1)
  if (!annee) throw new Error(`${quoi} : la France est absente`)
  const tous = pleines
    .filter((o) => o.annee === annee && (o.geo === UNION || (o.geo.length === 2 && o.geo !== TROP_PETIT)))
    .map((o) => ({ geo: o.geo, x: nommerGeo(o.geo), y: o.y, provisoire: o.provisoire }))
    .sort((a, b) => b.y - a.y)
  if (new Set(tous.map((p) => p.geo)).size !== tous.length) throw new Error(`${quoi} : plusieurs valeurs pour un même pays`)
  const classes = tous.filter((p) => p.geo !== UNION)
  const gardes = new Set([...classes.slice(0, EXTREMES), ...classes.slice(-EXTREMES), ...tous.filter((p) => VOISINS.includes(p.geo))])
  const point = ({ x, y }: { x: string; y: number }) => ({ x, y })
  const france = classes.find((p) => p.geo === 'FR')!
  return {
    annee, points: tous.filter((p) => gardes.has(p)).map(point), france: point(france), haut: point(maximum(classes)), bas: point(minimum(classes)),
    union: tous.find((p) => p.geo === UNION)?.y ?? null,
    // À égalité, le même rang.
    rang: classes.filter((p) => p.y > france.y).length + 1, pays: classes.length, provisoire: france.provisoire,
  }
}
