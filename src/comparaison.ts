import { decimalesPour, nombre } from './format.ts'
import type { Indicateur } from './modele.ts'

export const PAYS_MAX = 6
export const INDICATEUR_DEFAUT = 'esperance-vie'
export const PAYS_DEFAUT = ['FRA', 'DEU', 'ESP', 'ITA']
const ANCIENNETE_MAX = 5

export interface Choix {
  indicateur: string
  pays: string[]
}

export interface Rang {
  pays: string
  annee: number
  valeur: number
  rang: number
}

export function lireAdresse(recherche: string, indicateurs: Set<string>, pays: Set<string>): Choix {
  const p = new URLSearchParams(recherche)
  const indicateur = p.get('i') ?? ''
  const demandes = (p.get('p') ?? '').toUpperCase().split(',').filter((c) => pays.has(c))
  const choisis = [...new Set(demandes)].slice(0, PAYS_MAX)
  return {
    indicateur: indicateurs.has(indicateur) ? indicateur : INDICATEUR_DEFAUT,
    pays: choisis.length ? choisis : [...PAYS_DEFAUT],
  }
}

export function ecrireAdresse({ indicateur, pays }: Choix): string {
  return `?i=${encodeURIComponent(indicateur)}&p=${pays.map(encodeURIComponent).join(',')}`
}

/**
 * Dernière valeur de chaque pays, sans celles qui datent trop par rapport à la plus récente.
 * L'âge ne dépend pas de la date de visite : certains indicateurs paraissent avec plusieurs années de retard.
 */
export function classer(i: Indicateur): Rang[] {
  const recente = Math.max(...Object.values(i.valeurs).map((s) => s.at(-1)?.[0] ?? 0))
  const lignes = Object.entries(i.valeurs)
    .flatMap(([pays, serie]) => {
      const derniere = serie.at(-1)
      return derniere && derniere[0] >= recente - ANCIENNETE_MAX ? [{ pays, annee: derniere[0], valeur: derniere[1] }] : []
    })
    .sort((a, b) => b.valeur - a.valeur)
  return lignes.map((l) => ({ ...l, rang: 1 + lignes.findIndex((x) => x.valeur === l.valeur) }))
}

export const afficher = (i: Indicateur, v: number) => nombre(v, i.unite, decimalesPour(v, i.unite))

export function phrase(i: Indicateur, pays: string[], nom: (code: string) => string): string {
  const classement = classer(i)
  const choisis = classement.filter((l) => pays.includes(l.pays))
  const [haut, bas] = [choisis[0], choisis.at(-1)]
  if (!haut || !bas) return pays.some((p) => i.valeurs[p]?.length) ? 'Pas de valeur assez récente pour les pays choisis.' : 'Aucune donnée disponible pour les pays choisis.'
  const dire = (l: Rang) => `${nom(l.pays)}, ${afficher(i, l.valeur)} (${l.annee})`
  const phrases =
    haut === bas
      ? [`${nom(haut.pays)} : ${afficher(i, haut.valeur)} (${haut.annee}).`]
      : [`Valeur la plus haute parmi les pays choisis : ${dire(haut)}.`, `La plus basse : ${dire(bas)}.`]
  const france = choisis.find((l) => l.pays === 'FRA')
  if (france) phrases.push(`La France est ${france.rang === 1 ? '1re' : france.rang + 'e'} sur ${classement.length} pays et territoires mesurés.`)
  return phrases.join(' ')
}

/** Un montant connu en milliards, dit en millions pour les plus petits. */
export function direMontant(v: number): string {
  const [n, echelle] = v >= 1 ? [v, 'milliards'] : [1000 * v, 'millions']
  return nombre(n, echelle, v >= 1 && v < 10 ? 1 : 0)
}

/** Les montants des pays choisis, l'année de leur dernière valeur ; null quand il n'y en a pas. */
export function phraseMontants(i: Indicateur, pays: string[], nom: (code: string) => string): string | null {
  const connus = classer(i)
    .filter((l) => pays.includes(l.pays))
    .flatMap(({ pays: p, annee }) => (i.montants?.[p] ?? []).filter(([a]) => a === annee).map(([, montant]) => ({ p, annee, montant })))
    .sort((a, b) => b.montant - a.montant)
  if (!connus.length) return null
  const commune = new Set(connus.map((c) => c.annee)).size === 1
  const dire = (c: (typeof connus)[number]) => `${nom(c.p)}, ${direMontant(c.montant)}${commune ? '' : ` (${c.annee})`}`
  return `En dollars${commune ? ` (${connus[0]!.annee})` : ''} : ${connus.map(dire).join(' ; ')}.`
}

export function tirer(ids: string[], actuel?: string): string {
  const autres = ids.filter((id) => id !== actuel)
  const choix = autres.length ? autres : ids
  return choix[Math.floor(Math.random() * choix.length)]!
}
