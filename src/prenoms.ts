import { nombre } from './format.ts'
import type { Point } from './modele.ts'

/** Années de suite où le prénom est classé : la première, puis une valeur par an. */
export type Suite = [debut: number, valeurs: number[]][]
export interface Prenoms {
  debut: number
  fin: number
  /** Nombre de prénoms retenus par an, pour les filles et pour les garçons. */
  rangs: number
  /** Sous l'écriture la plus donnée ; `autres` : les écritures réunies avec elle, comme Lea avec Léa. */
  noms: Record<string, { F?: Suite; M?: Suite; autres?: string[] }>
}

export const ecrituresDe = ({ noms }: Prenoms) => Object.entries(noms).flatMap(([nom, { autres = [] }]) => [nom, ...autres])

const SERIES = [['F', 'Filles'], ['M', 'Garçons']] as const

/** « Léa », « lea » et « LEA » sont le même prénom, « jean pierre » et « Jean-Pierre » aussi. */
export const normaliser = (saisie: string) =>
  saisie.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').trim().toUpperCase().replace(/[\s\-‐‑–']+/g, '-')

export interface PrenomTrouve {
  nom: string
  /** Une valeur par an et par série ; null quand le prénom n'est pas classé. */
  points: Point[]
}

export function trouver({ debut, fin, noms }: Prenoms, saisie: string): PrenomTrouve | null {
  const cherche = normaliser(saisie)
  const nom = cherche && Object.keys(noms).find((n) => normaliser(n) === cherche)
  if (!nom) return null
  const points = SERIES.flatMap(([sexe, serie]) => {
    const suite = noms[nom]![sexe]
    if (!suite) return []
    const parAn = new Map(suite.flatMap(([depart, valeurs]) => valeurs.map((v, i) => [depart + i, v] as const)))
    return Array.from({ length: fin - debut + 1 }, (_, i) => ({ x: String(debut + i), y: parAn.get(debut + i) ?? null, serie }))
  })
  return { nom: [nom, ...(noms[nom]!.autres ?? [])].join(' ou '), points }
}

/** L'année record de chaque série, et la dernière année où le prénom était classé. */
export function raconter({ nom, points }: PrenomTrouve, { fin, rangs }: Prenoms): string {
  const phrases = [...Map.groupBy(points, (p) => p.serie!)].map(([serie, tous]) => {
    const classes = tous.filter((p): p is Point & { y: number } => p.y !== null)
    const record = classes.reduce((a, b) => (b.y > a.y ? b : a))
    const derniere = classes.at(-1)!.x
    const suite = derniere === String(fin) ? `Il était encore dans les ${rangs} premiers en ${fin}.` : `Il n'est plus dans les ${rangs} premiers depuis ${Number(derniere) + 1}.`
    return `${serie} : ${nom} a connu son record en ${record.x}, avec ${nombre(record.y)} naissances. ${suite}`
  })
  return phrases.join(' ')
}
