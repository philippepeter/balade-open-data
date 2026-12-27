import { readFileSync } from 'node:fs'
import { lignesCsv } from '../../collecte/datagouv.ts'
import { lireEurostat } from '../../collecte/lecteurs.ts'
import { flux } from './planete.ts'

export const extrait = (f: string) => readFileSync(new URL(`../extraits/public/${f}`, import.meta.url))
export const json = <T = unknown>(f: string): T => JSON.parse(extrait(f).toString()) as T
export const europe = (f: string) => lireEurostat(json(f))
/** Les lignes d'un extrait, lues comme dans une vraie collecte. */
export const lignes = (f: string, colonnes: string[]) => lignesCsv(flux(extrait(f)), { colonnes, quoi: f, separateur: ';' })
export async function* suite<T>(...elements: T[]): AsyncGenerator<T> {
  yield* elements
}
