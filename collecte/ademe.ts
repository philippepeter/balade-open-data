import { lireLignes, type Ligne } from './lecteurs.ts'
import { telecharger } from './moteur.ts'

const PORTAIL = 'https://data.ademe.fr'
/** Le portail ne donne pas plus de lignes d'un coup. */
const MAX_LIGNES = 10_000

export function lireAdeme(reponse: unknown, champs: string[], quoi: string): Ligne[] {
  const { total, results } = (reponse ?? {}) as { total?: number; results?: unknown }
  const lignes = lireLignes(results, champs, quoi)
  if (lignes.length !== total) throw new Error(`${quoi} : réponse incomplète, ${lignes.length} lignes sur ${total}`)
  return lignes
}

export const ademe = async (jeu: string, champs: string[]): Promise<Ligne[]> =>
  lireAdeme(await (await telecharger(`${PORTAIL}/data-fair/api/v1/datasets/${jeu}/lines?${new URLSearchParams({ size: String(MAX_LIGNES), select: champs.join(',') })}`)).json(), champs, jeu)

/** Année de la dernière mise à jour des données. */
export async function versionAdeme(jeu: string): Promise<string> {
  const { dataUpdatedAt } = (await (await telecharger(`${PORTAIL}/data-fair/api/v1/datasets/${jeu}?select=dataUpdatedAt`)).json()) as { dataUpdatedAt?: string }
  const annee = /^\d{4}/.exec(dataUpdatedAt ?? '')?.[0]
  if (!annee) throw new Error(`${jeu} : date de mise à jour absente`)
  return annee
}
