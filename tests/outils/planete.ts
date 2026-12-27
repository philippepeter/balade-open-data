import { readFileSync } from 'node:fs'
import { lireEcolab } from '../../collecte/datagouv.ts'
import { lireEurostat } from '../../collecte/lecteurs.ts'

export const extrait = (f: string) => readFileSync(new URL(`../extraits/planete/${f}`, import.meta.url))
export const json = (f: string): unknown => JSON.parse(extrait(f).toString())
export const europe = (f: string) => lireEurostat(json(f))
export const ecolab = (f: string, champs: string[], maille: 'departement' | 'commune' = 'departement') => lireEcolab(extrait(f).toString(), maille, champs, f)
/** Un fichier entier d'un coup, ou coupé en morceaux d'une taille donnée comme un vrai téléchargement. */
export async function* flux(contenu: Buffer, morceau = contenu.length): AsyncGenerator<Buffer> {
  for (let i = 0; i < contenu.length; i += morceau) yield contenu.subarray(i, i + morceau)
}
