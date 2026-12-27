import { lirePeriode, nombre, typo } from './format.ts'

export interface CommuneFibre {
  nom: string
  /** Logements et locaux professionnels. */
  locaux: number
  /** Ceux que l'on peut raccorder à la fibre. */
  fibre: number
  /** Première année de fermeture, quand le cuivre s'arrête par étapes. */
  debut?: string
  /** Année où le cuivre est fermé partout ; null si elle n'est pas connue. */
  fermeture: string | null
}
/** Les communes d'un département, par code. */
export interface CommunesFibre {
  departement: string
  /** 2026-T2 */
  trimestre: string
  communes: Record<string, CommuneFibre>
}

function direFibre({ locaux, fibre }: CommuneFibre): string {
  const tous = `${nombre(locaux)} logements et locaux de la commune`
  if (!locaux) return 'aucun logement ni local n\'est compté dans la commune'
  if (!fibre) return `aucun des ${tous} ne peut encore être raccordé à la fibre`
  if (fibre >= locaux) return `les ${tous} peuvent tous être raccordés à la fibre`
  const part = (100 * fibre) / locaux
  return `${part > 99 ? 'plus de 99 %' : part < 1 ? 'moins de 1 %' : nombre(part, '%')} des ${tous} peuvent être raccordés à la fibre`
}

export function raconterFibre(commune: CommuneFibre, trimestre: string): string {
  const { debut, fermeture } = commune
  const cuivre = "La fermeture du réseau en cuivre, celui du téléphone fixe et de l'ADSL,"
  const date = !fermeture
    ? 'La date de fermeture du réseau en cuivre n\'est pas connue.'
    : fermeture < trimestre.slice(0, 4)
      ? `${cuivre} y était prévue en ${fermeture} au plus tard.`
      : `${cuivre} y est prévue ${debut ? `par étapes, de ${debut} à ${fermeture}` : `en ${fermeture}`}.`
  return typo(`Au ${lirePeriode(trimestre)}, ${direFibre(commune)}. ${date}`)
}
