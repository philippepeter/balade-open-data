import { readFileSync } from 'node:fs'
import { lireFeuilles } from '../../collecte/classeurs.ts'
import { lireEcolab } from '../../collecte/datagouv.ts'
import { lireBdm, lireEurostat, lireMelodi } from '../../collecte/lecteurs.ts'

export { flux } from './planete.ts'
export const extrait = (f: string) => readFileSync(new URL(`../extraits/circuler/${f}`, import.meta.url))
export const json = <T = unknown>(f: string): T => JSON.parse(extrait(f).toString()) as T
export const europe = (f: string) => lireEurostat(json(f))
export const insee = (f: string) => lireMelodi(json(f))
export const series = (f: string) => lireBdm(extrait(f).toString())
export const ecolab = (f: string, champs: string[]) => lireEcolab(extrait(f).toString(), 'departement', champs, f)
export const feuille = (f: string, nom: string) => lireFeuilles(extrait(f), [nom])[nom]!
