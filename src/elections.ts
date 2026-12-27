import { nombre, typo } from './format.ts'

export interface CommuneElections {
  nom: string
  /** Listes au premier tour des municipales ; 0 quand la commune n'y figure pas. */
  listes: number
  /** Tour qui a décidé. */
  tour: 1 | 2
  /** Voix d'avance de la première liste ; null si elle était seule, ou si personne n'a été élu. */
  ecart: number | null
  /** % des inscrits au premier tour des municipales ; null quand les nombres du fichier sont impossibles. */
  participation: number | null
  /** Même chose à la présidentielle ; null aussi quand la commune a changé de périmètre. */
  presidentielle: number | null
}
/** Les communes d'un département, par code. */
export interface CommunesElections {
  departement: string
  /** Années des dernières élections. */
  municipales: string
  presidentielle: string
  /** % des inscrits en France, au premier tour des municipales. */
  france: number
  communes: Record<string, CommuneElections>
}

/** Au-delà, l'avance n'a plus rien de serré. */
const SERRE = 20

const direPart = (p: number) => (p < 100 && p > 99 ? 'plus de 99 %' : p > 0 && p < 1 ? 'moins de 1 %' : nombre(p, '%'))
const majuscule = (s: string) => s[0]!.toUpperCase() + s.slice(1)

function direResultat({ listes, tour, ecart }: CommuneElections): string {
  if (listes < 2 || ecart === null) return ''
  const avance = ecart === 0
    ? ', à égalité de voix : la loi donne alors la victoire à la liste dont les candidats sont en moyenne les plus âgés'
    : ecart > SERRE ? '' : `, à ${ecart === 1 ? 'une' : ecart} voix près`
  return ` L'élection s'est jouée ${tour === 2 ? 'au second tour' : 'dès le premier tour'}${avance}.`
}

export function raconterElections(commune: CommuneElections, { municipales, presidentielle, france }: CommunesElections): string {
  const { listes, participation } = commune
  const votes = !listes
    ? "aucun vote n'est connu sous ce nom : la commune n'avait pas de liste candidate, ou elle a fusionné avec une autre."
    : `${listes === 1 ? 'une seule liste se présentait' : `${listes} listes se présentaient`}.${direResultat(commune)} ${
        participation === null ? 'Participation au premier tour : non disponible.' : `${majuscule(direPart(participation))} des inscrits ont voté au premier tour, contre ${direPart(france)} en France.`
      }`
  const avant = commune.presidentielle === null
    ? `Participation à la présidentielle de ${presidentielle} : non disponible.`
    : `À la présidentielle de ${presidentielle}, ${direPart(commune.presidentielle)} des inscrits ${presidentielle < municipales ? 'avaient' : 'ont'} voté au premier tour.`
  return typo(`Aux municipales de ${municipales}, ${votes} ${avant}`)
}
