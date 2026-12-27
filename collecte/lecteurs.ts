import { parse } from 'csv-parse/sync'
import { lireNombre } from '../src/format.ts'
import type { Valeur } from '../src/modele.ts'
import { telecharger } from './moteur.ts'

/** Une valeur, ses dimensions et ses précisions (année des prix…), quel que soit l'organisme. */
export interface Observation {
  dims: Record<string, string>
  y: Valeur
}
export interface Mesure {
  x: string
  y: Valeur
}
export interface SerieBdm {
  id: string
  titre: string
  /** FE pour la France, D45 pour un département. */
  zone: string
  points: Mesure[]
}
type Filtres = Record<string, string | string[]>

const chiffre = (v: unknown): Valeur => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const nonVide = <T>(liste: T[], quoi: string): T[] => {
  if (!liste.length) throw new Error(`${quoi} : aucune observation`)
  return liste
}
const requete = (filtres: Filtres) =>
  new URLSearchParams(Object.entries(filtres).flatMap(([k, v]) => [v].flat().map((x): [string, string] => [k, x])))

/** Au-delà, l'Insee coupe la réponse sans le signaler. */
export const MAX_MELODI = 5000

interface ReponseMelodi {
  identifier?: string
  observations?: { dimensions: Record<string, string>; measures: Record<string, { value?: number }>; attributes?: Record<string, string | null> }[]
}

export function lireMelodi(reponse: unknown): Observation[] {
  const { identifier = 'Melodi', observations = [] } = (reponse ?? {}) as ReponseMelodi
  if (observations.length >= MAX_MELODI) throw new Error(`${identifier} : réponse incomplète`)
  return nonVide(observations, identifier).map(({ dimensions, measures, attributes = {} }) => ({
    dims: { ...Object.fromEntries(Object.entries(attributes).filter((a): a is [string, string] => a[1] !== null)), ...dimensions, ...(dimensions.GEO && { GEO: dimensions.GEO.replace(/^\d{4}-/, '') }) },
    y: chiffre(Object.values(measures)[0]?.value),
  }))
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const attributs = (balise: string) =>
  Object.fromEntries([...balise.matchAll(/([\w:]+)="([^"]*)"/g)].map(([, nom, v]) => [nom!, v!.replace(/&(\w+);/g, (tout, e: string) => ENTITES[e] ?? tout)]))

/** Clé : identifiant de la série. Les séries arrêtées par l'Insee sont écartées. */
export function lireBdm(xml: string): Map<string, SerieBdm> {
  const series = [...xml.matchAll(/<Series\s([^>]*)>([\s\S]*?)<\/Series>/g)].map(([, tete, corps]) => {
    const { IDBANK: id = '', TITLE_FR: titre = '', REF_AREA: zone = '', SERIE_ARRETEE: arretee } = attributs(tete!)
    const points = [...corps!.matchAll(/<Obs\s([^>]*)>/g)]
      .map(([, obs]) => attributs(obs!))
      .map((o) => ({ x: (o.TIME_PERIOD ?? '').replace('-Q', '-T'), y: lireNombre(o.OBS_VALUE) }))
      .sort((a, b) => a.x.localeCompare(b.x))
    return { id, titre, zone, points, arretee: arretee === 'TRUE' || titre.endsWith('Série arrêtée') }
  })
  return new Map(series.filter((s) => !s.arretee).map(({ arretee: _, ...s }) => [s.id, s]))
}

export function serie(series: Map<string, SerieBdm>, id: string): SerieBdm {
  const trouvee = series.get(id)
  if (!trouvee?.points.length) throw new Error(`série ${id} arrêtée ou absente`)
  return trouvee
}

interface ReponseEurostat {
  label?: string
  error?: { label: string }[]
  id?: string[]
  size?: number[]
  dimension?: Record<string, { category: { index: Record<string, number> } }>
  value?: Record<string, number>
  status?: Record<string, string>
}

/** Format JSON-stat : une case par combinaison, la dernière dimension variant le plus vite. */
export function lireEurostat(reponse: unknown): Observation[] {
  const { label = 'Eurostat', error, id = [], size = [], dimension = {}, value = {}, status = {} } = (reponse ?? {}) as ReponseEurostat
  if (error) throw new Error(`Eurostat : ${error.map((e) => e.label).join(' ; ')}`)
  const codes = id.map((d) => Object.entries(dimension[d]!.category.index).sort((a, b) => a[1] - b[1]).map(([code]) => code))
  const total = id.length ? size.reduce((a, b) => a * b, 1) : 0
  return nonVide(Array.from({ length: total }), label).map((_, i) => {
    const dims: Record<string, string> = {}
    for (let reste = i, d = id.length - 1; d >= 0; d--) {
      dims[id[d]!] = codes[d]![reste % size[d]!]!
      reste = Math.floor(reste / size[d]!)
    }
    if (status[i]) dims.OBS_FLAG = status[i]
    return { dims, y: chiffre(value[i]) }
  })
}

export function lireBce(csv: string): Mesure[] {
  const lignes = parse(csv, { columns: true, skip_empty_lines: true }) as { TIME_PERIOD: string; OBS_VALUE: string }[]
  return nonVide(lignes, 'BCE').map((l) => ({ x: l.TIME_PERIOD, y: lireNombre(l.OBS_VALUE) })).sort((a, b) => a.x.localeCompare(b.x))
}

export type Ligne = Record<string, unknown>

/** Les lignes d'un portail de ministère, une fois vérifié que les colonnes attendues existent. */
export function lireLignes(reponse: unknown, champs: string[], quoi: string): Ligne[] {
  const lignes = nonVide(Array.isArray(reponse) ? (reponse as Ligne[]) : [], quoi)
  const absent = champs.find((c) => !(c in lignes[0]!))
  if (absent) throw new Error(`${quoi} : colonne ${absent} absente`)
  return lignes
}
const MASQUES = new Set(['', '<5', 'NA', 'nd'])
/** « <5 », « NA » et « nd » cachent une valeur : la case est vide, pas nulle. Tout autre texte doit être un nombre. */
export function valeur(l: Ligne, champ: string): Valeur {
  const v = l[champ]
  if (typeof v !== 'string') return chiffre(v)
  if (MASQUES.has(v.trim())) return null
  const n = lireNombre(v)
  if (n === null) throw new Error(`case ${champ} illisible : « ${v} »`)
  return n
}
export function texte(l: Ligne, champ: string): string {
  const v = l[champ]
  if (v === null || v === undefined || v === '') throw new Error(`case ${champ} vide`)
  return String(v)
}

export async function melodi(jeu: string, filtres: Filtres): Promise<Observation[]> {
  return lireMelodi(await (await telecharger(`https://api.insee.fr/melodi/data/${jeu}?${requete({ ...filtres, maxResult: String(MAX_MELODI) })}`)).json())
}
/** `SERIES_BDM/<identifiant>` pour une série, ou le nom d'un flux. */
export async function bdm(chemin: string): Promise<Map<string, SerieBdm>> {
  return lireBdm(await (await telecharger(`https://api.insee.fr/series/BDM/data/${chemin}`)).text())
}
export async function eurostat(base: 'statistics' | 'comext', jeu: string, filtres: Filtres): Promise<Observation[]> {
  const racine = base === 'comext' ? 'https://ec.europa.eu/eurostat/api/comext/dissemination' : 'https://ec.europa.eu/eurostat/api/dissemination'
  return lireEurostat(await (await telecharger(`${racine}/statistics/1.0/data/${jeu}?${requete(filtres)}`)).json())
}
export async function bce(cle: string): Promise<Mesure[]> {
  return lireBce(await (await telecharger(`https://data-api.ecb.europa.eu/service/data/${cle}?format=csvdata&detail=dataonly`)).text())
}

/** Export complet d'un jeu publié sur le portail d'un ministère (Opendatasoft). */
export async function ministere(hote: string, jeu: string, filtres: { select: string; where?: string; group_by?: string }): Promise<Ligne[]> {
  const champs = filtres.select.split(/,\s*(?![^(]*\))/).map((c) => c.split(' as ').at(-1)!.trim())
  const url = `https://${hote}/api/explore/v2.1/catalog/datasets/${jeu}/exports/json?${requete(filtres)}`
  return lireLignes(await (await telecharger(url)).json(), champs, jeu)
}
