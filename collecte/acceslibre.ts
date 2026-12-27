import { corps, fichierDatagouv, lignesCsv } from './datagouv.ts'

/** 220 Mo : le téléchargement prend plus d'une minute quand le serveur est chargé. */
const DELAI = 200_000
const QUOI = 'lieux accessibles'

/** Par type de lieu : entrées franchissables en fauteuil, et entrées avec des marches. */
export type Entrees = Map<string, { oui: number; non: number }>

export const FICHIER_LIEUX = /^acceslibre\.csv$/

export async function compterEntrees(flux: AsyncIterable<Uint8Array>): Promise<Entrees> {
  const entrees: Entrees = new Map()
  const colonnes = ['activite', 'entree_plain_pied', 'entree_ascenseur_pmr', 'entree_marches_rampe', 'entree_pmr']
  for await (const l of lignesCsv(flux, { colonnes, quoi: QUOI })) {
    const { activite, entree_plain_pied: plainPied, entree_marches_rampe: rampe } = l as { activite: string; entree_plain_pied: string; entree_marches_rampe: string }
    // Une fiche qui ne dit rien de l'entrée ne compte pas.
    if (plainPied !== 'True' && plainPied !== 'False') continue
    if (!entrees.has(activite)) entrees.set(activite, { oui: 0, non: 0 })
    const franchissable = plainPied === 'True' || l.entree_ascenseur_pmr === 'True' || l.entree_pmr === 'True' || rampe === 'fixe' || rampe === 'amovible'
    entrees.get(activite)![franchissable ? 'oui' : 'non']++
  }
  return entrees
}

export async function telechargerEntrees(): Promise<Entrees> {
  return compterEntrees(corps(await fichierDatagouv('60a528e8b656ce01b4c0c0a6', FICHIER_LIEUX, QUOI, DELAI), QUOI))
}
