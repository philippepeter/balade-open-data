import { corps, lignesCsv } from './datagouv.ts'
import { telecharger } from './moteur.ts'

const JEU = '53698f4ca3a729239d2036df'
const QUOI = 'accidents de la route'
const DELAI = 120_000
const PIETON = '3'
const TUE = '2'

/** Usagers par véhicule, d'après la notice du ministère. Le reste (quad, tracteur, autocar, voiturette…) est rare. */
const VEHICULES: [nom: string, codes: string[]][] = [
  ['Voiture', ['7']],
  ['Moto', ['2', '30', '31', '32', '33', '34', '41', '42', '43']],
  ['Vélo', ['1', '80']],
  ['Camionnette', ['10']],
  ['Trottinette', ['50', '60']],
  ['Camion', ['13', '14', '15', '16', '17']],
]
const TYPES = new Map(VEHICULES.flatMap(([nom, codes]) => codes.map((c) => [c, nom])))

export interface Accidents {
  annee: string
  /** Accidents puis morts, par heure de la journée, de 0 à 23. */
  accidents: number[]
  morts: number[]
  /** Morts par type d'usager. */
  victimes: Record<string, number>
}
type Cases = Record<string, string>

export function compterAccidents(caracteristiques: Cases[], usagers: Cases[], vehicules: Cases[]): Accidents {
  const annees = new Set(caracteristiques.map((c) => c.an!))
  if (annees.size !== 1) throw new Error(`${QUOI} : ${annees.size ? 'plusieurs années' : 'aucun accident'}`)
  const heures = new Map(caracteristiques.map((c) => {
    const heure = Number(/^(\d{1,2}):\d\d/.exec(c.hrmn!)?.[1] ?? NaN)
    if (!(heure < 24)) throw new Error(`${QUOI} : heure « ${c.hrmn} » illisible`)
    return [c.Num_Acc!, heure]
  }))
  const accidents = Array<number>(24).fill(0)
  for (const h of heures.values()) accidents[h]!++

  const types = new Map(vehicules.map((v) => [`${v.Num_Acc} ${v.id_vehicule}`, TYPES.get(v.catv!.trim())]))
  const morts = Array<number>(24).fill(0)
  const victimes: Record<string, number> = {}
  for (const u of usagers.filter((x) => x.grav!.trim() === TUE)) {
    const heure = heures.get(u.Num_Acc!)
    if (heure === undefined) throw new Error(`${QUOI} : accident ${u.Num_Acc} sans heure`)
    morts[heure]!++
    const type = u.catu!.trim() === PIETON ? 'Piétons' : (types.get(`${u.Num_Acc} ${u.id_vehicule}`) ?? 'Autres')
    victimes[type] = (victimes[type] ?? 0) + 1
  }
  return { annee: [...annees][0]!, accidents, morts, victimes }
}

/** Trois fichiers par an, dont le titre change un peu d'une année à l'autre : les plus récents publiés tous les trois. */
export function choisirAccidents(jeu: unknown): string[] {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const parAnnee = (motif: RegExp) => new Map(resources.flatMap(({ title, url }) => {
    const annee = motif.exec(title)?.[1]
    return annee ? [[annee, url] as const] : []
  }))
  const fichiers = [/^car[a-z]*[-_](\d{4})\.csv$/i, /^usagers[-_](\d{4})\.csv$/i, /^vehicules[-_](\d{4})\.csv$/i].map(parAnnee)
  const annee = [...fichiers[0]!.keys()].filter((a) => fichiers.every((f) => f.has(a))).sort().at(-1)
  if (!annee) throw new Error(`${QUOI} : fichiers introuvables`)
  return fichiers.map((f) => f.get(annee)!)
}

export async function telechargerAccidents(): Promise<Accidents> {
  const urls = choisirAccidents(await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${JEU}/`)).json())
  const colonnes = [['Num_Acc', 'an', 'hrmn'], ['Num_Acc', 'id_vehicule', 'catu', 'grav'], ['Num_Acc', 'id_vehicule', 'catv']]
  const [caracteristiques, usagers, vehicules] = await Promise.all(urls.map(async (url, i) =>
    Array.fromAsync(lignesCsv(corps(await telecharger(url, { delai: DELAI }), QUOI), { colonnes: colonnes[i]!, quoi: QUOI, separateur: ';' }))))
  return compterAccidents(caracteristiques!, usagers!, vehicules!)
}
