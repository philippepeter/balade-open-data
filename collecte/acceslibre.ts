import { pipeline, Readable } from 'node:stream'
import { parse } from 'csv-parse'
import { telecharger } from './moteur.ts'

const JEU = 'https://www.data.gouv.fr/api/1/datasets/60a528e8b656ce01b4c0c0a6/'
/** 220 Mo : le téléchargement prend plus d'une minute quand le serveur est chargé. */
const DELAI = 200_000

/** Par type de lieu : entrées franchissables en fauteuil, et entrées avec des marches. */
export type Entrees = Map<string, { oui: number; non: number }>

export function choisirFichierLieux(jeu: unknown): string {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const fichier = resources.find((r) => r.title === 'acceslibre.csv')
  if (!fichier) throw new Error('lieux accessibles : fichier introuvable')
  return fichier.url
}

const COLONNES = ['activite', 'entree_plain_pied', 'entree_ascenseur_pmr', 'entree_marches_rampe', 'entree_pmr']

/** Lit au fil de l'eau : le fichier ne tient jamais en entier en mémoire. */
export async function compterEntrees(flux: AsyncIterable<Uint8Array>): Promise<Entrees> {
  const entrees: Entrees = new Map()
  let rangs: number[] | undefined
  const lignes = pipeline(Readable.from(flux), parse({ bom: true, skip_empty_lines: true }), () => {})
  for await (const ligne of lignes as AsyncIterable<string[]>) {
    if (!rangs) {
      rangs = COLONNES.map((c) => ligne.indexOf(c))
      const absente = COLONNES.find((_, i) => rangs![i] === -1)
      if (absente) throw new Error(`lieux accessibles : colonne ${absente} absente`)
      continue
    }
    const [activite, plainPied, ascenseur, rampe, dediee] = rangs.map((r) => ligne[r]!) as [string, string, string, string, string]
    // Une fiche qui ne dit rien de l'entrée ne compte pas.
    if (plainPied !== 'True' && plainPied !== 'False') continue
    if (!entrees.has(activite)) entrees.set(activite, { oui: 0, non: 0 })
    const franchissable = plainPied === 'True' || ascenseur === 'True' || dediee === 'True' || rampe === 'fixe' || rampe === 'amovible'
    entrees.get(activite)![franchissable ? 'oui' : 'non']++
  }
  return entrees
}

export async function telechargerEntrees(): Promise<Entrees> {
  const url = choisirFichierLieux(await (await telecharger(JEU)).json())
  const { body } = await telecharger(url, { delai: DELAI })
  if (!body) throw new Error('lieux accessibles : fichier vide')
  return compterEntrees(body as unknown as AsyncIterable<Uint8Array>)
}
