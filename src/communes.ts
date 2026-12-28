import { lirePeriode, typo } from './format.ts'
import { normaliser } from './prenoms.ts'

export interface Commune {
  nom: string
  /** Potentiel du sous-sol à dégager du radon, de 1 (faible) à 3 (fort). */
  radon: 1 | 2 | 3 | null
  /** Vrai quand les arrondissements de la ville diffèrent : `radon` est alors le plus fort. */
  radonInegal?: true
  /** Nombre de reconnaissances en catastrophe naturelle, par cause ; vide si jamais reconnue. */
  types: Record<string, number>
  /** Un événement peut avoir plusieurs causes : ce n'est pas la somme de `types`. */
  evenements: number
  /** Année de l'événement le plus récent. */
  derniere: string | null
}
/** Les communes d'un département, par code. */
export interface Communes {
  departement: string
  /** Mois du dernier arrêté connu. */
  jusqua: string
  communes: Record<string, Commune>
}

/** Un seul événement par commune : nommé, jamais compté. */
const TEMPETES: Record<string, string> = { 'Tempête de 1982': 'tempête de novembre 1982', 'Tempête de 1999': 'tempête de décembre 1999' }
const RADON = { 1: 'faible', 2: 'moyen', 3: 'fort' }

const cle = (nom: string) => normaliser(nom.replace(/[’().]/g, ' ')).replace(/^-|-$/g, '').replace(/\bST-/g, 'SAINT-').replace(/\bSTE-/g, 'SAINTE-')
const sansArticle = (nom: string) => cle(nom).replace(/^(LE|LA|LES|L)-/, '')

/** Ce qu'il faut pour chercher : des noms, par code. */
interface Noms {
  communes: Record<string, { nom: string }>
}

/** « Paris 15e », « Lyon 3 » ou « Marseille 1er arrondissement » : les données portent sur la ville entière. */
const ARRONDISSEMENT = /^(PARIS|LYON|MARSEILLE)-\d{1,2}-?(ER|E|EME)?(-ARRONDISSEMENT)?$/
export const estArrondissement = (saisie: string) => ARRONDISSEMENT.test(cle(saisie))

/** Le code de la commune qui porte ce nom, avec ou sans son article. */
export function chercher({ communes }: Noms, demande: string): string | null {
  const saisie = ARRONDISSEMENT.exec(cle(demande))?.[1] ?? demande
  for (const forme of [cle, sansArticle]) {
    const cherche = forme(saisie)
    const trouvee = cherche && Object.keys(communes).find((code) => forme(communes[code]!.nom) === cherche)
    if (trouvee) return trouvee
  }
  return null
}

/** Jusqu'à cinq noms qui commencent comme la saisie. */
export function proposer({ communes }: Noms, saisie: string): string[] {
  const debut = sansArticle(saisie)
  if (!debut) return []
  return Object.values(communes).map((c) => c.nom).filter((nom) => sansArticle(nom).startsWith(debut)).sort((a, b) => a.localeCompare(b, 'fr')).slice(0, 5)
}

export const typesDe = ({ types }: Commune) => Object.entries(types).sort((a, b) => Number(a[0] in TEMPETES) - Number(b[0] in TEMPETES) || b[1] - a[1])

const PLUSIEURS = 'Un même événement peut avoir plusieurs causes.'
const RADON_DIT = "Ce gaz radioactif naturel monte du sous-sol et peut s'accumuler dans les logements"

export function raconter(commune: Commune, jusqua: string): string {
  const types = typesDe(commune)
  const { evenements: n, radon } = commune
  const periode = `en état de catastrophe naturelle entre 1982 et ${lirePeriode(jusqua)}`
  const causes = types.map(([type, fois]) => TEMPETES[type] ?? `${type === 'Autre' ? 'autre' : type.toLowerCase()}${n > 1 ? ` (${fois} fois)` : ''}`)
  const phrases = n
    ? [
        `La commune a été reconnue ${n > 1 ? `${n} fois` : 'une seule fois'} ${periode}.`,
        `${causes.length > 1 ? 'Causes' : 'Cause'} : ${new Intl.ListFormat('fr', { type: 'conjunction' }).format(causes)}.`,
        ...(n > 1 && types.reduce((s, [, fois]) => s + fois, 0) > n ? [PLUSIEURS] : []),
        ...(n > 1 || !(types[0]![0] in TEMPETES) ? [`Le dernier événement date de ${commune.derniere}.`] : []),
      ]
    : [`La commune n'a jamais été reconnue ${periode}. Cela ne veut pas dire qu'elle est sans risque.`]
  phrases.push(`Potentiel radon : ${!radon ? 'non disponible' : commune.radonInegal ? `jusqu'à ${RADON[radon]}, selon l'arrondissement` : RADON[radon]}.`)
  if (radon) phrases.push(`${RADON_DIT}${{ 1: ', même là où le potentiel est faible.', 2: '.', 3: ' : il se mesure facilement, et aérer chaque jour aide à le chasser.' }[radon]}`)
  return typo(phrases.join(' ')).replace(/(\d) fois/g, '$1\u00a0fois')
}
