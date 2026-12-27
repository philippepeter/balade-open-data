import { readFileSync } from 'node:fs'
import { expect } from 'vitest'
import { controler } from '../../collecte/controle.ts'
import { lireBce, lireBdm, lireEurostat, lireMelodi } from '../../collecte/lecteurs.ts'
import type { Question } from '../../src/modele.ts'

export const extrait = (f: string) => readFileSync(new URL(`../extraits/economie/${f}`, import.meta.url))
export const insee = (f: string) => lireMelodi(JSON.parse(extrait(f).toString()))
export const series = (f: string) => lireBdm(extrait(f).toString())
export const europe = (f: string) => lireEurostat(JSON.parse(extrait(f).toString()))
export const banque = (f: string) => lireBce(extrait(f).toString())

/** Ce que toute question publiée doit respecter. */
export function verifier(questions: Question[], ids: string[]) {
  expect(questions.map((q) => q.id)).toEqual(ids)
  expect(controler({ questions }, null)).toEqual([])
  for (const q of questions) {
    expect(q.retenir, q.id).not.toMatch(/undefined|NaN|null|\[object|  /)
    expect(q.retenir, q.id).toMatch(/\d.*\.$/)
  }
}
/** Texte sans espaces insécables, pour comparer une phrase. */
export const lisible = (texte: string) => texte.replace(/[\u00a0\u202f]/g, ' ')
