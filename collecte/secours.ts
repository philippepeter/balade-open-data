import { corps, lignesCsv } from './datagouv.ts'
import { telecharger } from './moteur.ts'

const FICHIER = 'https://secmar.antoine-augusti.fr/operations_stats.csv'
const QUOI = 'secours en mer'
const DELAI = 200_000

/** Bateaux et engins, sous leur nom courant. Les totaux « plaisance » et « loisirs nautiques » n'y sont pas : ils les additionnent. */
export const ENGINS: Record<string, string> = {
  nombre_flotteurs_plaisance_a_moteur_impliques: 'Bateau à moteur',
  nombre_flotteurs_plaisance_a_voile_impliques: 'Voilier',
  nombre_flotteurs_peche_impliques: 'Bateau de pêche',
  nombre_flotteurs_commerce_impliques: 'Navire de commerce',
  nombre_flotteurs_kitesurf_impliques: 'Kitesurf',
  nombre_flotteurs_canoe_kayak_aviron_impliques: 'Canoë, kayak, aviron',
  nombre_flotteurs_annexe_impliques: 'Annexe',
  nombre_flotteurs_plaisance_voile_legere_impliques: 'Voile légère',
  nombre_flotteurs_planche_a_voile_impliques: 'Planche à voile',
  nombre_flotteurs_vehicule_nautique_a_moteur_impliques: 'Jet-ski',
}

/** Par année : le nombre d'opérations, le jour de la dernière, et les engins concernés. */
export type Secours = Record<string, { total: number; dernierJour: string; engins: Record<string, number> }>

export async function compterSecours(flux: AsyncIterable<Uint8Array>): Promise<Secours> {
  const secours: Secours = {}
  const engins = Object.keys(ENGINS)
  for await (const l of lignesCsv(flux, { colonnes: ['date', ...engins], quoi: QUOI })) {
    const jour = l.date!
    const annee = (secours[jour.slice(0, 4)] ??= { total: 0, dernierJour: jour, engins: Object.fromEntries(engins.map((e) => [e, 0])) })
    annee.total++
    if (jour > annee.dernierJour) annee.dernierJour = jour
    for (const e of engins) annee.engins[e]! += Number(l[e])
  }
  return secours
}

export const telechargerSecours = async (): Promise<Secours> => compterSecours(corps(await telecharger(FICHIER, { delai: DELAI }), QUOI))
