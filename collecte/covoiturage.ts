import { corps, lignesCsv } from './datagouv.ts'
import { telecharger } from './moteur.ts'

const JEU = '5e8ee97c16601da4ee24ffb7'
const QUOI = 'covoiturage'
/** 350 Mo, lus au fil de l'eau. */
const DELAI = 240_000

export interface Covoiturages {
  /** 2026-11 */
  mois: string
  total: number
  /** Trajets par département de départ ; un départ à l'étranger n'en a pas. */
  departements: Record<string, number>
}

/** Un fichier peut contenir quelques trajets partis juste après minuit, le mois suivant : on les laisse de côté. */
const PART_DU_MOIS = 0.95

export async function compterCovoiturages(lignes: AsyncIterable<Record<string, string>>): Promise<Covoiturages> {
  const parMois = new Map<string, Covoiturages>()
  const vus = new Set<string>()
  for await (const l of lignes) {
    if (vus.has(l.journey_id!)) continue
    vus.add(l.journey_id!)
    const mois = l.journey_start_date!.slice(0, 7)
    const compte = parMois.get(mois) ?? { mois, total: 0, departements: {} }
    parMois.set(mois, compte)
    compte.total++
    const departement = l.journey_start_department!
    if (departement) compte.departements[departement] = (compte.departements[departement] ?? 0) + 1
  }
  if (!parMois.size) throw new Error(`${QUOI} : fichier vide`)
  const principal = [...parMois.values()].reduce((a, b) => (b.total > a.total ? b : a))
  if (principal.total < PART_DU_MOIS * vus.size) throw new Error(`${QUOI} : plusieurs mois dans un même fichier`)
  return principal
}

/** Un fichier par mois. Certains mois ont des variantes, au titre plus long. */
export function choisirMois(jeu: unknown): string {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const mois = resources.filter((r) => /^\d{4}-\d\d\.csv$/.test(r.title)).sort((a, b) => a.title.localeCompare(b.title)).at(-1)
  if (!mois) throw new Error(`${QUOI} : fichier introuvable`)
  return mois.url
}

export async function telechargerCovoiturages(): Promise<Covoiturages> {
  const url = choisirMois(await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${JEU}/`)).json())
  const flux = corps(await telecharger(url, { delai: DELAI }), QUOI)
  return compterCovoiturages(lignesCsv(flux, { colonnes: ['journey_id', 'journey_start_date', 'journey_start_department'], quoi: QUOI, separateur: ';' }))
}
