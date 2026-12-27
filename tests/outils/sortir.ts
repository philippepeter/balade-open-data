import { readFileSync } from 'node:fs'
import { lignesCsv } from '../../collecte/datagouv.ts'
import { lireEurostat, lireMelodi } from '../../collecte/lecteurs.ts'
import { flux } from './planete.ts'

export const extrait = (f: string) => readFileSync(new URL(`../extraits/sortir/${f}`, import.meta.url))
export const json = <T = unknown>(f: string): T => JSON.parse(extrait(f).toString()) as T
export const europe = (f: string) => lireEurostat(json(f))
export const insee = (f: string) => lireMelodi(json(f))
/** Les lignes d'un extrait, lues comme dans une vraie collecte. */
export const lignes = (f: string, colonnes: string[], separateur: ',' | ';' | '|' = ';', contenu = extrait(f)) => lignesCsv(flux(contenu), { colonnes, quoi: f, separateur })
