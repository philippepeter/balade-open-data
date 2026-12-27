import { nombre } from '../../src/format.ts'
import type { Question, Source } from '../../src/modele.ts'
import { telecharger, type Collecteur } from '../moteur.ts'

const FILIERES = {
  nucleaire: 'Nucléaire',
  hydraulique: 'Hydraulique',
  eolien: 'Éolien',
  solaire: 'Solaire',
  gaz: 'Gaz',
  bioenergies: 'Bioénergies',
  charbon: 'Charbon',
  fioul: 'Fioul',
} as const
type Filiere = keyof typeof FILIERES
const CLES = Object.keys(FILIERES) as Filiere[]

export type LigneMois = { annee: number; mois: number; consommation: number; n: number } & Record<Filiere, number>
export interface LigneHeure {
  heure: string
  consommation: number | null
  n: number
}

const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']
const HIVER = [12, 1, 2]
const ETE = [6, 7, 8]

const SOURCE: Source = {
  nom: 'éCO2mix, RTE via Open Data Réseaux Énergies',
  url: 'https://odre.opendatasoft.com/explore/dataset/eco2mix-national-cons-def/',
  licence: 'Licence Ouverte 2.0',
}

const arrondir = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d
const lireHeure = (h: string) => `${Number(h.slice(0, 2))} h${h.endsWith(':00') ? '' : ' ' + h.slice(3)}`

/** Moyenne pondérée par le nombre de mesures, car les mois n'ont pas tous la même durée. */
function moyenne(lignes: LigneMois[], cle: Filiere | 'consommation'): number {
  const n = lignes.reduce((s, l) => s + l.n, 0)
  return lignes.reduce((s, l) => s + l[cle] * l.n, 0) / n
}

function parts(lignes: LigneMois[]): Record<Filiere, number> {
  const valeurs = CLES.map((c) => [c, moyenne(lignes, c)] as const)
  const total = valeurs.reduce((s, [, v]) => s + v, 0)
  return Object.fromEntries(valeurs.map(([c, v]) => [c, (100 * v) / total])) as Record<Filiere, number>
}

export function anneesCompletes(mois: LigneMois[], anneeCourante: number): Map<number, LigneMois[]> {
  const parAnnee = Map.groupBy(mois.filter((l) => l.annee < anneeCourante), (l) => l.annee)
  return new Map([...parAnnee].filter(([, l]) => new Set(l.map((x) => x.mois)).size === 12).sort(([a], [b]) => a - b))
}

export function construireEnergie(mois: LigneMois[], heures: LigneHeure[], anneeCourante: number): Question[] {
  const annees = anneesCompletes(mois, anneeCourante)
  const derniere = [...annees.keys()].at(-1)
  const premiere = [...annees.keys()][0]
  if (derniere === undefined || premiere === undefined) throw new Error('aucune année complète')
  for (const l of [...annees.values()].flat()) {
    const vide = (['consommation', ...CLES] as const).find((c) => typeof l[c] !== 'number')
    if (vide) throw new Error(`${vide} absent en ${l.mois}/${l.annee}`)
  }
  const commun = { theme: 'energie' as const, source: SOURCE }
  const uneAnnee = { debut: String(derniere), fin: String(derniere) }

  const demiHeures = heures
    .filter((h): h is LigneHeure & { consommation: number } => h.n > 0 && h.consommation !== null)
    .sort((a, b) => a.heure.localeCompare(b.heure))
    .map((h) => ({ x: h.heure, y: arrondir(h.consommation) }))
  if (!demiHeures.length) throw new Error('aucune consommation horaire')
  const pointe = demiHeures.reduce((a, b) => (b.y > a.y ? b : a))
  const creux = demiHeures.reduce((a, b) => (b.y < a.y ? b : a))

  const cetteAnnee = annees.get(derniere)!
  const partsActuelles = parts(cetteAnnee)
  const origine = CLES.map((c) => ({ x: FILIERES[c], y: arrondir(partsActuelles[c], 2) })).sort((a, b) => b.y - a.y)

  const parMois = [...cetteAnnee].sort((a, b) => a.mois - b.mois)
  const saison = (liste: number[]) => moyenne(parMois.filter((l) => liste.includes(l.mois)), 'consommation')
  const ecart = 100 * (saison(HIVER) / saison(ETE) - 1)

  const renouvelables = [...annees].flatMap(([annee, lignes]) => {
    const p = parts(lignes)
    return (['solaire', 'eolien'] as const).map((c) => ({ x: String(annee), y: arrondir(p[c], 2), serie: FILIERES[c] }))
  })
  const somme = (annee: number) => {
    const p = parts(annees.get(annee)!)
    return p.solaire + p.eolien
  }

  return [
    {
      ...commun,
      id: 'energie-heure-de-pointe',
      titre: "À quelle heure la France consomme-t-elle le plus d'électricité ?",
      retenir: `En moyenne en ${derniere}, le pic arrive à ${lireHeure(pointe.x)} et le creux à ${lireHeure(creux.x)}. Entre les deux, la consommation varie de ${nombre(100 * (pointe.y / creux.y - 1), '%')}.`,
      graphique: { type: 'courbe', unite: 'MW', axeX: 'Heure' },
      points: demiHeures,
      periode: uneAnnee,
    },
    {
      ...commun,
      id: 'energie-origine',
      titre: "D'où vient notre électricité ?",
      retenir: `En ${derniere}, la première source est la filière ${origine[0]!.x.toLowerCase()}, avec ${nombre(origine[0]!.y, '%')} de la production. La deuxième est la filière ${origine[1]!.x.toLowerCase()}, avec ${nombre(origine[1]!.y, '%')}.`,
      graphique: { type: 'barres', unite: '%', axeX: 'Filière' },
      points: origine,
      periode: uneAnnee,
      limite: "Part de chaque filière dans l'électricité produite en France métropolitaine, hors échanges avec les pays voisins.",
    },
    {
      ...commun,
      id: 'energie-hiver-ete',
      titre: "Combien consomme-t-on de plus en hiver qu'en été ?",
      retenir: `En ${derniere}, la France a consommé en moyenne ${nombre(ecart, '%')} de plus en hiver qu'en été.`,
      graphique: { type: 'barres', unite: 'MW', axeX: 'Mois' },
      points: parMois.map((l) => ({ x: MOIS[l.mois - 1]!, y: arrondir(l.consommation) })),
      periode: uneAnnee,
      limite: 'Hiver : janvier, février et décembre. Été : juin, juillet et août. Puissance moyenne appelée.',
    },
    {
      ...commun,
      id: 'energie-solaire-eolien',
      titre: "Quelle place ont prise le solaire et l'éolien ?",
      retenir: `Le solaire et l'éolien réunis sont passés de ${nombre(somme(premiere), '%', 1)} de la production en ${premiere} à ${nombre(somme(derniere), '%', 1)} en ${derniere}.`,
      graphique: { type: 'aires', unite: '%', axeX: 'Année' },
      points: renouvelables,
      periode: { debut: String(premiere), fin: String(derniere) },
    },
  ]
}

const BASE = 'https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/eco2mix-national-cons-def/records'

async function interroger<T>(parametres: Record<string, string>): Promise<T[]> {
  const url = `${BASE}?${new URLSearchParams({ timezone: 'Europe/Paris', limit: '1000', ...parametres })}`
  return ((await (await telecharger(url)).json()) as { results: T[] }).results
}

export const energie: Collecteur = {
  nom: 'energie',
  async collecter() {
    const anneeCourante = new Date().getFullYear()
    const mois = await interroger<LigneMois>({
      select: ['consommation', ...CLES].map((c) => `avg(${c}) as ${c}`).join(',') + ',count(consommation) as n',
      group_by: 'year(date_heure) as annee,month(date_heure) as mois',
    })
    const derniere = [...anneesCompletes(mois, anneeCourante).keys()].at(-1)
    const heures = await interroger<LigneHeure>({
      select: 'avg(consommation) as consommation,count(consommation) as n',
      where: `year(date_heure)=${derniere}`,
      group_by: 'heure',
      limit: '100',
    })
    return { questions: construireEnergie(mois, heures, anneeCourante) }
  },
}
