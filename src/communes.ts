import { typo } from './format.ts'
import { normaliser } from './prenoms.ts'

export interface Commune {
  nom: string
  /** Potentiel du sous-sol à dégager du radon, de 1 (faible) à 3 (fort). */
  radon: 1 | 2 | 3 | null
  /** Nombre de reconnaissances en catastrophe naturelle, par type ; vide si jamais reconnue. */
  types: Record<string, number>
  /** Année de l'événement le plus récent. */
  derniere: string | null
}
/** Les communes d'un département, par code. */
export interface Communes {
  departement: string
  communes: Record<string, Commune>
}

/** Un type nommé autrement dans une phrase, et qui ne se compte pas. */
const TEMPETE = 'Tempête de 1999'
const RADON = { 1: 'faible', 2: 'moyen', 3: 'fort' }

const cle = (nom: string) => normaliser(nom.replace(/[’()]/g, ' ')).replace(/^-|-$/g, '').replace(/\bST-/g, 'SAINT-').replace(/\bSTE-/g, 'SAINTE-')
const sansArticle = (nom: string) => cle(nom).replace(/^(LE|LA|LES|L)-/, '')

/** Le code de la commune qui porte ce nom, avec ou sans son article. */
export function chercher({ communes }: Communes, saisie: string): string | null {
  for (const forme of [cle, sansArticle]) {
    const cherche = forme(saisie)
    const trouvee = cherche && Object.keys(communes).find((code) => forme(communes[code]!.nom) === cherche)
    if (trouvee) return trouvee
  }
  return null
}

/** Jusqu'à cinq noms qui commencent comme la saisie. */
export function proposer({ communes }: Communes, saisie: string): string[] {
  const debut = sansArticle(saisie)
  if (!debut) return []
  return Object.values(communes).map((c) => c.nom).filter((nom) => sansArticle(nom).startsWith(debut)).sort((a, b) => a.localeCompare(b, 'fr')).slice(0, 5)
}

export const typesDe = ({ types }: Commune) => Object.entries(types).sort((a, b) => Number(a[0] === TEMPETE) - Number(b[0] === TEMPETE) || b[1] - a[1])

export function raconter(commune: Commune): string {
  const types = typesDe(commune)
  const total = types.reduce((s, [, n]) => s + n, 0)
  const detail = types.map(([type, n]) => (type === TEMPETE ? 'tempête de décembre 1999' : `${type === 'Autre' ? 'autre cause' : type.toLowerCase()}${total > 1 ? ` (${n} fois)` : ''}`))
  const phrases = total
    ? [
        `La commune a été reconnue ${total > 1 ? `${total} fois` : 'une seule fois'} en état de catastrophe naturelle depuis 1982 : ${new Intl.ListFormat('fr', { type: 'conjunction' }).format(detail)}.`,
        ...(total > 1 || types[0]![0] !== TEMPETE ? [`Le dernier événement date de ${commune.derniere}.`] : []),
      ]
    : ["La commune n'a jamais été reconnue en état de catastrophe naturelle depuis 1982. Cela ne veut pas dire qu'elle est sans risque."]
  phrases.push(`Potentiel radon : ${commune.radon ? RADON[commune.radon] : 'non disponible'}.`)
  if (commune.radon === 3) phrases.push("Ce gaz radioactif naturel monte du sous-sol et peut s'accumuler dans les logements : il se mesure facilement, et aérer chaque jour aide à le chasser.")
  return typo(phrases.join(' ')).replace(/(\d) fois/g, '$1\u00a0fois')
}
