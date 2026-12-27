import { readFileSync } from 'node:fs'
import { lireMelodi, type Ligne } from '../../collecte/lecteurs.ts'

export const extrait = (f: string) => readFileSync(new URL(`../extraits/vivre/${f}`, import.meta.url))
export const json = (f: string): unknown => JSON.parse(extrait(f).toString())
export const insee = (f: string) => lireMelodi(json(f))
export const lignes = (f: string) => json(f) as Ligne[]
