import type { Source } from '../src/modele.ts'
import { telecharger } from './moteur.ts'

/** Les balises GPS posées sur quelques oiseaux envoient des centaines de milliers de positions : seules comptent les observations faites par des personnes. */
const FILTRES: [string, string][] = [['country', 'FR'], ['basisOfRecord', 'HUMAN_OBSERVATION'], ['license', 'CC_BY_4_0'], ['license', 'CC0_1_0']]
const OISEAUX = '212'

export const GBIF: Source = {
  nom: "GBIF, observations d'oiseaux en France",
  url: `https://www.gbif.org/occurrence/search?country=FR&class_key=${OISEAUX}&basis_of_record=HUMAN_OBSERVATION&license=CC_BY_4_0&license=CC0_1_0`,
  licence: 'CC BY 4.0 et CC0',
}

export function adresseGbif(taxon: Record<string, string>, facette: 'month' | 'speciesKey', [debut, fin]: [string, string]): string {
  return `https://api.gbif.org/v1/occurrence/search?${new URLSearchParams([...FILTRES, ...Object.entries(taxon), ['year', `${debut},${fin}`], ['limit', '0'], ['facet', facette], ['facetLimit', '12']])}`
}

/** Nombre d'observations par valeur de la facette, de la plus fréquente à la moins fréquente. */
export function lireFacette(reponse: unknown, champ: string, quoi: string): Map<string, number> {
  const { facets = [] } = (reponse ?? {}) as { facets?: { field: string; counts: { name: string; count: number }[] }[] }
  const comptes = facets.find((f) => f.field === champ)?.counts ?? []
  if (!comptes.length) throw new Error(`${quoi} : aucune observation`)
  return new Map(comptes.map((c) => [c.name, c.count]))
}

export interface Observations {
  periode: [debut: string, fin: string]
  /** Tous oiseaux confondus. */
  total: number
  mois: Map<string, number>
  hirondelle: Map<string, number>
  coucou: Map<string, number>
  especes: Map<string, number>
}

export async function telechargerObservations(periode: [string, string]): Promise<Observations> {
  const lire = async (taxon: Record<string, string>, facette: 'month' | 'speciesKey', quoi: string) => {
    const reponse = (await (await telecharger(adresseGbif(taxon, facette, periode))).json()) as { count: number }
    return { total: reponse.count, comptes: lireFacette(reponse, facette === 'month' ? 'MONTH' : 'SPECIES_KEY', quoi) }
  }
  const { total, comptes: mois } = await lire({ classKey: OISEAUX }, 'month', 'oiseaux par mois')
  const { comptes: hirondelle } = await lire({ taxonKey: '9515886' }, 'month', 'hirondelle rustique')
  const { comptes: coucou } = await lire({ taxonKey: '5231918' }, 'month', 'coucou gris')
  const { comptes: especes } = await lire({ classKey: OISEAUX }, 'speciesKey', 'oiseaux par espèce')
  return { periode, total, mois, hirondelle, coucou, especes }
}
