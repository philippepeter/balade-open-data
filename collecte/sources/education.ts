import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { LICENCE_ETAT } from '../drees.ts'
import { ministere, texte, valeur, type Ligne } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { arrondir, evolution, liste, maximum } from '../phrases.ts'

const HOTE = 'data.education.gouv.fr'
const REUSSITE = 'fr-en-reussite-au-baccalaureat-origine-sociale'
const GENERATION = 'fr-en-proportion-de-bacheliers-dans-une-generation'
const COLLEGES = 'fr-en-indicateur_segregation_sociale_colleges'
const source = (jeu: string, nom: string) => ({ nom: `Éducation nationale, ${nom}`, url: `https://${HOTE}/explore/dataset/${jeu}/`, licence: LICENCE_ETAT })

const ENSEMBLE = 'Ensemble'
/** Les grandes catégories ; le fichier donne aussi deux sous-catégories, déjà comptées ici. */
const MILIEUX: Record<string, string> = {
  'Cadres, professions intellectuelles supérieures': 'Cadres',
  'Professions intermédiaires': 'Professions intermédiaires',
  'Agriculteurs exploitants': 'Agriculteurs',
  "Artisans, commerçants, chefs d'entreprise": 'Artisans, commerçants',
  Employés: 'Employés',
  Retraités: 'Retraités',
  'Autres personnes sans activité professionnelle': 'Sans activité',
  Ouvriers: 'Ouvriers',
}
const [LARGE, ETROIT] = ['France hors Mayotte', 'France hors DROM']

type An = { x: string; y: number }
const parAnnee = (points: An[]) => points.sort((a, b) => a.x.localeCompare(b.x))
const pourcentages = (lignes: Ligne[], champ: string): An[] =>
  parAnnee(lignes.flatMap((l) => {
    const y = valeur(l, champ)
    return y === null ? [] : [{ x: texte(l, 'annee'), y }]
  }))

export function construireEducation(reussite: Ligne[], generation: Ligne[], colleges: Ligne[]): Question[] {
  const commun = { theme: 'education' as const }

  const ensemble = pourcentages(reussite.filter((l) => l.origine_sociale === ENSEMBLE), 'pourcentage_d_admis_au_baccalaureat')
  if (!ensemble.length) throw new Error('bac : ligne « Ensemble » absente')
  const [premier, dernier, record] = [ensemble[0]!, ensemble.at(-1)!, maximum(ensemble)]

  const large = generation.filter((l) => l.perimetre_geo === LARGE)
  const depuisLarge = parAnnee(large.map((l) => ({ x: texte(l, 'annee'), y: 0 })))[0]?.x ?? '9999'
  const jeunes = pourcentages([...large, ...generation.filter((l) => l.perimetre_geo === ETROIT && texte(l, 'annee') < depuisLarge)], 'pourcentage_de_bacheliers_dans_une_generation')
  if (jeunes.length < 2 || new Set(jeunes.map((p) => p.x)).size !== jeunes.length) throw new Error('bacheliers dans une génération : années en double ou absentes')
  const [g0, g1] = [jeunes[0]!, jeunes.at(-1)!]
  const provisoires = parAnnee(large.filter((l) => /provisoire/i.test(texte(l, 'caracteristique'))).map((l) => ({ x: texte(l, 'annee'), y: 0 }))).map((p) => p.x)

  const session = reussite.filter((l) => l.annee === dernier.x)
  const partGenerale = (origine: string) => {
    const l = session.find((s) => s.origine_sociale === origine)
    const [admis, generaux] = l ? [valeur(l, 'nombre_d_admis_au_baccalaureat'), valeur(l, 'nombre_d_admis_au_baccalaureat_general')] : [null, null]
    if (!admis || generaux === null) throw new Error(`bac ${dernier.x} : « ${origine} » absent`)
    return arrondir((100 * generaux) / admis, 1)
  }
  const milieux = Object.entries(MILIEUX).map(([origine, x]) => ({ x, y: partGenerale(origine) })).sort((a, b) => b.y - a.y)
  const [cadres, ouvriers] = [MILIEUX['Cadres, professions intellectuelles supérieures'], MILIEUX.Ouvriers].map((x) => milieux.find((m) => m.x === x)!) as [An, An]

  const [prive, publics] = [pourcentages(colleges, 'p_tfav_pr'), pourcentages(colleges, 'p_tfav_pu')]
  if (!prive.length || prive.map((p) => p.x).join() !== publics.map((p) => p.x).join()) throw new Error('collèges : public et privé ne couvrent pas les mêmes années')
  const [pr0, pu0, pr1, pu1] = [prive[0]!, publics[0]!, prive.at(-1)!, publics.at(-1)!]
  const sens = { stable: "n'a presque pas changé", hausse: "s'est creusé", baisse: "s'est réduit" }[evolution(pr0.y - pu0.y, pr1.y - pu1.y)]

  return [
    {
      ...commun,
      id: 'education-bac',
      titre: 'Comment évolue la réussite au bac ?',
      retenir: `En ${dernier.x}, ${nombre(dernier.y, '%', 1)} des candidats ont obtenu le bac, contre ${nombre(premier.y, '%', 1)} en ${premier.x}. Le record : ${nombre(record.y, '%', 1)} en ${record.x}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Candidats reçus au bac', axeX: 'Année', decimales: 1 },
      points: ensemble,
      source: source(REUSSITE, 'réussite au baccalauréat'),
      periode: { debut: premier.x, fin: dernier.x },
      limite: 'Bacs général, technologique et professionnel ensemble. En 2020, année du confinement, les notes de contrôle continu ont remplacé les épreuves ; en 2021, elles ont encore beaucoup compté.',
    },
    {
      ...commun,
      id: 'education-generation',
      titre: 'Combien de jeunes ont le bac ?',
      retenir: `En ${g1.x}, ${nombre(g1.y, '%', 1)} des jeunes d'une génération ont le bac. En ${g0.x}, ils étaient ${nombre(g0.y, '%', 1)}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Bacheliers dans une génération', axeX: 'Année', decimales: 1 },
      points: jeunes,
      source: source(GENERATION, 'proportion de bacheliers dans une génération'),
      periode: { debut: g0.x, fin: g1.x },
      limite: `Part de tous les jeunes d'une même génération, pas seulement des candidats. Les départements d'outre-mer sont comptés à partir de ${depuisLarge}, sauf Mayotte.${provisoires.length ? ` Chiffres de ${liste(provisoires)} provisoires.` : ''}`,
    },
    {
      ...commun,
      id: 'education-milieu',
      titre: 'Le milieu social pèse-t-il sur le bac obtenu ?',
      retenir: `En ${dernier.x}, ${nombre(partGenerale(ENSEMBLE), '%', 1)} des bacheliers ont un bac général, plutôt que technologique ou professionnel. C'est ${nombre(cadres.y, '%', 1)} chez les enfants de cadres et ${nombre(ouvriers.y, '%', 1)} chez les enfants d'ouvriers.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Bacs généraux parmi les bacheliers, selon le métier des parents', axeX: 'Milieu', decimales: 1 },
      points: milieux,
      source: source(REUSSITE, "réussite au baccalauréat selon l'origine sociale"),
      periode: { debut: dernier.x, fin: dernier.x },
      limite: "Un bac général n'est pas meilleur qu'un autre. Le chiffre montre un écart, pas sa cause. « Cadres » comprend les professeurs et les autres professions intellectuelles, « Artisans, commerçants » les chefs d'entreprise. Les bacheliers dont on ne connaît pas le milieu ne sont pas montrés.",
    },
    {
      ...commun,
      id: 'education-public-prive',
      titre: 'Collèges publics et privés accueillent-ils les mêmes élèves ?',
      retenir: `En ${pr1.x}, ${nombre(pr1.y, '%', 1)} des collégiens du privé viennent d'un milieu très favorisé, contre ${nombre(pu1.y, '%', 1)} dans le public. Depuis ${pr0.x}, l'écart ${sens}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Collégiens de milieu très favorisé', axeX: 'Année', decimales: 1 },
      points: prive.flatMap((p, i) => [{ ...p, serie: 'Privé' }, { ...publics[i]!, serie: 'Public' }]),
      source: source(COLLEGES, 'mixité sociale dans les collèges'),
      periode: { debut: pr0.x, fin: pr1.x },
      limite: "Collèges privés sous contrat avec l'État. « Très favorisé », au sens du ministère : enfants de cadres, d'enseignants et de chefs d'entreprise de dix salariés ou plus. La moyenne cache de grands écarts d'un collège à l'autre.",
    },
  ]
}

export const education: Collecteur = {
  nom: 'education',
  async collecter() {
    const reussite = await ministere(HOTE, REUSSITE, { select: 'annee, origine_sociale, nombre_d_admis_au_baccalaureat, nombre_d_admis_au_baccalaureat_general, pourcentage_d_admis_au_baccalaureat' })
    const generation = await ministere(HOTE, GENERATION, { select: 'annee, perimetre_geo, caracteristique, pourcentage_de_bacheliers_dans_une_generation', where: "serie='Tous baccalauréats'" })
    const colleges = await ministere(HOTE, COLLEGES, { select: 'annee, p_tfav_pu, p_tfav_pr', where: "nom_academie='France entière'" })
    return { questions: construireEducation(reussite, generation, colleges) }
  },
}
