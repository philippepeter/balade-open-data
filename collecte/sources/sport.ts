import { nombre } from '../../src/format.ts'
import type { Question, Source } from '../../src/modele.ts'
import { choisirParAnnee, corps, jeuDatagouv, lignesCsv } from '../datagouv.ts'
import { LICENCE_ETAT } from '../drees.ts'
import { eurostat, type Observation } from '../lecteurs.ts'
import { COLONNES_LICENCES, compterLicences, estUnSport, type Licences } from '../licences.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { compter } from '../opendatasoft.ts'
import { choisir, jeuEurostat, palmares } from '../organismes.ts'
import { arrondir, direEcart, extremes, maximum, rang } from '../phrases.ts'

const LICENCES = '53699ebba3a729239d205f58'
const [HOTE_ES, DATA_ES] = ['data.education.gouv.fr', 'data-es-recensement-des-equipements-sportifs-et-lieux-de-pratique-complet']
const [HOTE_JO, ASSOCIATIONS] = ['journal-officiel-datadila.opendatasoft.com', 'jo_associations']
/** Les annonces de création d'associations, sans leurs rectificatifs. */
const CREATIONS = 'metadonnees_type_code="1" and etatavis="Initial"'
/** La loi date de juillet 1901 : la première année entière est la suivante. */
const PREMIERE_ANNEE = 1902
const COUPURE = 5
const AFFICHES = 10
/** Pour comparer la part des femmes entre des sports de taille comparable. */
const SEUIL = 100_000

/** Tranches du graphique, tranches du fichier des licences, codes d'Eurostat. */
const TRANCHES: [nom: string, licences: string[], population: string[]][] = [
  ['5 à 9 ans', ['5 à 9 ans'], ['Y5-9']], ['10 à 14 ans', ['10 à 14 ans'], ['Y10-14']], ['15 à 19 ans', ['15 à 19 ans'], ['Y15-19']],
  ...[20, 30, 40, 50, 60, 70].map((a): [string, string[], string[]] => [`${a} à ${a + 9} ans`, [`${a} à ${a + 4} ans`, `${a + 5} à ${a + 9} ans`], [`Y${a}-${a + 4}`, `Y${a + 5}-${a + 9}`]]),
]

const EQUIPEMENTS: Record<string, string> = {
  'Divers équipements Sports de nature': 'Sports de nature',
  'Terrain de grands jeux': 'Terrains de football, rugby…',
  'Court de tennis': 'Courts de tennis',
  Boulodrome: 'Terrains de boules',
  'Multisports/City-stades': 'Terrains multisports',
  'Salle multisports': 'Salles multisports',
  'Salle non spécialisée': 'Salles polyvalentes',
  'Equipement équestre': 'Équitation',
  'Salle ou terrain spécialisé': 'Salles spécialisées',
  'Terrain extérieur de petits jeux collectifs': 'Terrains de basket, handball…',
  "Equipement d'activités de forme et de santé": 'Musculation et remise en forme',
  "Site d'activités aquatiques et nautiques": 'Sports nautiques',
  "Equipement d'athlétisme": 'Athlétisme',
}

const AUTRES = 'Autres'
/** Les domaines du Journal officiel, en mots courts. */
const DOMAINES: Record<string, string> = {
  'culture, pratiques d’activités artistiques, culturelles': 'Culture et arts',
  'Sports, activités de plein air': 'Sport et plein air',
  'clubs de loisirs, relations': 'Loisirs',
  "amicales, groupements affinitaires, groupements d'entraide (hors défense de droits fondamentaux": 'Amicales et entraide',
  'éducation formation': 'Éducation et formation',
  'associations caritatives, humanitaires, aide au développement, développement du bénévolat': 'Humanitaire et bénévolat',
  'action socio-culturelle': 'Action socioculturelle',
  'Environnement, cadre de vie': 'Environnement et cadre de vie',
  santé: 'Santé',
  'interventions sociales': 'Action sociale',
  'information communication': 'Information et communication',
  'représentation, promotion et défense d’intérêts économiques': 'Intérêts économiques',
  'activités religieuses, spirituelles ou philosophiques': 'Religion et philosophie',
  "aide à l'emploi, développement local, promotion de solidarités économiques, vie locale": 'Emploi et vie locale',
  'préservation du patrimoine': 'Patrimoine',
  'activités politiques': 'Politique',
  'défense de droits fondamentaux, activités civiques': 'Défense des droits',
  ...Object.fromEntries(['Domaines Divers', 'Tourisme', 'armée (dont préparation militaire, médailles)', 'chasse pêche', 'clubs, cercles de réflexion', 'conduite d’activités économiques', 'justice', 'logement', 'recherche', 'services et établissements médico-sociaux', 'services familiaux, services aux personnes âgées', 'sécurité, protection civile'].map((d) => [d, AUTRES])),
}

export interface SourcesSport {
  /** Année du recensement des licences. */
  annee: string
  licences: Licences
  /** Population par tranche de cinq ans. */
  ages: Observation[]
  /** Nombre d'équipements par famille. */
  equipements: Map<string, number>
  /** Bassins de natation par année de mise en service. */
  bassins: Map<string, number>
  activite: Observation[]
  /** Associations créées par année. */
  naissances: Map<string, number>
  projets: Map<string, number>
  anneeProjets: string
  /** La liste des équipements est à jour du jour de la collecte. */
  anneeEnCours: string
  /** Plus petit nombre de licences pour comparer la part des femmes. */
  seuil?: number
}

const somme = (valeurs: Iterable<number>) => [...valeurs].reduce((a, b) => a + b, 0)

function parTranche(licences: Licences, population: Observation[], annee: string): { x: string; y: number }[] {
  const habitants = choisir(population, { time: annee })
  return TRANCHES.map(([x, tranches, codes]) => {
    const presents = codes.map((age) => choisir(habitants, { age })[0]?.y ?? null)
    if (presents.some((p) => p === null)) throw new Error(`population : « ${x} » absent en ${annee}`)
    return { x, y: (100 * somme(tranches.map((t) => licences.ages.get(t)!))) / somme(presents as number[]) }
  })
}

const [AVANT, DEPUIS] = [1960, 2020]
function parDecennie(bassins: Map<string, number>): { x: string; y: number }[] {
  const points = new Map([`Avant ${AVANT}`, ...[1960, 1970, 1980, 1990, 2000, 2010].map((d) => `Années ${d}`), `Depuis ${DEPUIS}`].map((x) => [x, 0]))
  for (const [date, n] of bassins) {
    if (!date) continue
    const annee = Number(date)
    if (!Number.isInteger(annee) || annee < 1700 || annee > 2100) throw new Error(`piscines : année illisible « ${date} »`)
    const x = annee < AVANT ? `Avant ${AVANT}` : annee >= DEPUIS ? `Depuis ${DEPUIS}` : `Années ${10 * Math.floor(annee / 10)}`
    points.set(x, points.get(x)! + n)
  }
  return [...points].map(([x, y]) => ({ x, y }))
}

function parDomaine(projets: Map<string, number>): { x: string; y: number }[] {
  const domaines = new Map<string, number>()
  for (const [libelle, n] of projets) {
    if (!libelle) continue
    const domaine = DOMAINES[libelle.split('/')[0]!]
    if (!domaine) throw new Error(`associations : domaine « ${libelle} » inconnu`)
    domaines.set(domaine, (domaines.get(domaine) ?? 0) + n)
  }
  const total = somme(domaines.values())
  const nommes = [...domaines].filter(([d]) => d !== AUTRES).sort((a, b) => b[1] - a[1])
  const reste = somme(nommes.slice(AFFICHES - 1).map(([, n]) => n)) + (domaines.get(AUTRES) ?? 0)
  return [...nommes.slice(0, AFFICHES - 1), [AUTRES, reste] as const].map(([x, n]) => ({ x, y: (100 * n) / total }))
}

/** Les annonces de décembre paraissent parfois début janvier : une année est close quand la suivante a commencé dans les données. */
export function derniereAnneeClose(naissances: Map<string, number>): string {
  const annees = [...naissances.keys()].filter((a) => /^\d{4}$/.test(a)).sort()
  if (!annees.length) throw new Error('associations : aucune année')
  return String(Number(annees.at(-1)) - 1)
}

export function construireSport({ annee, licences, ages, equipements, bassins, activite, naissances, projets, anneeProjets, anneeEnCours, seuil = SEUIL }: SourcesSport): Question[] {
  const commun = { theme: 'sport' as const }
  const CLUBS = jeuDatagouv(LICENCES, 'Injep, recensement des licences et clubs sportifs')
  const EQUIPES: Source = { nom: 'Ministère des Sports, Data ES', url: `https://${HOTE_ES}/explore/dataset/${DATA_ES}/`, licence: LICENCE_ETAT }
  const JOURNAL: Source = { nom: 'Direction de l’information légale et administrative, Journal officiel des associations', url: `https://${HOTE_JO}/explore/dataset/${ASSOCIATIONS}/`, licence: LICENCE_ETAT }

  const sports = [...licences.federations].filter(([, f]) => estUnSport(f)).map(([x, f]) => ({ x, y: f.total, femmes: (100 * f.femmes) / f.total })).sort((a, b) => b.y - a.y)
  const [premier, deuxieme] = sports
  const mixtes = sports.filter((s) => s.y >= seuil).map((s) => ({ x: s.x, y: s.femmes }))
  const [plus, moins] = [extremes(mixtes, 1)[0]!, extremes(mixtes, 1).at(-1)!]

  const tranches = parTranche(licences, ages, annee)
  const pic = maximum(tranches)
  const vingtaine = tranches.find((t) => t.x === '20 à 29 ans')!

  const familles = [...equipements].filter(([f]) => f).map(([x, y]) => ({ x: EQUIPEMENTS[x] ?? x, y })).sort((a, b) => b.y - a.y).slice(0, AFFICHES)
  const decennies = parDecennie(bassins)
  const decennie = maximum(decennies)
  const dates = somme(decennies.map((d) => d.y))
  const europe = palmares(activite, 'activité physique')

  const [debut, fin] = [String(PREMIERE_ANNEE), derniereAnneeClose(naissances)]
  const creations = Array.from({ length: Number(fin) - PREMIERE_ANNEE + 1 }, (_, i) => {
    const x = String(PREMIERE_ANNEE + i)
    const y = naissances.get(x)
    if (!y) throw new Error(`associations : aucune création en ${x}`)
    return { x, y }
  })
  const [derniere, record] = [creations.at(-1)!, maximum(creations)]
  const VINGT = 20
  const avant = creations.at(-1 - VINGT)!
  const domaines = parDomaine(projets)

  return [
    {
      ...commun,
      id: 'sport-licences',
      titre: 'Quel sport compte le plus de licenciés ?',
      retenir: `En ${annee}, ${premier!.x.toLowerCase()} et ${deuxieme!.x.toLowerCase()} arrivent en tête, avec ${nombre(premier!.y / 1e6, 'millions', 1)} et ${nombre(deuxieme!.y / 1e6, 'millions', 1)} de licences. Tous les clubs réunis en comptent ${nombre(licences.total / 1e6, 'millions', 1)}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Licences', axeX: 'Sport', decimales: 0 },
      points: sports.slice(0, AFFICHES).map(({ x, y }) => ({ x, y })),
      source: CLUBS,
      periode: { debut: annee, fin: annee },
      limite: "Une licence n'est pas une personne : on peut en avoir deux. Le sport à l'école, à l'université ou sans club n'est pas compté. Les fédérations qui réunissent plusieurs sports ne sont pas dans le graphique.",
    },
    {
      ...commun,
      id: 'sport-femmes',
      titre: 'Quels sports attirent le plus les femmes ?',
      retenir: `La part de femmes va de ${nombre(moins.y, '%')} (${moins.x.toLowerCase()}) à ${nombre(plus.y, '%')} (${plus.x.toLowerCase()}) des licences en ${annee}. Tous clubs confondus, elle est de ${nombre((100 * licences.femmes) / licences.total, '%')}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part de femmes parmi les licences', axeX: 'Sport', coupure: COUPURE, decimales: 1 },
      points: extremes(mixtes, COUPURE, 1),
      source: CLUBS,
      periode: { debut: annee, fin: annee },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles, parmi les ${mixtes.length} sports d'au moins ${nombre(seuil)} licences. Sans le sport scolaire et universitaire.`,
    },
    {
      ...commun,
      id: 'sport-ages',
      titre: "À quel âge s'inscrit-on dans un club ?",
      retenir: `En ${annee}, les clubs de sport comptent ${nombre(pic.y)} licences pour 100 habitants de ${pic.x}, plus qu'à tout autre âge. De 20 à 29 ans, il y en a ${nombre(vingtaine.y)} pour 100.`,
      graphique: { type: 'barres', unite: '', mesure: 'Licences pour 100 habitants du même âge', axeX: "Tranche d'âge", decimales: 1 },
      points: tranches.map((t) => ({ x: t.x, y: arrondir(t.y, 1) })),
      source: CLUBS,
      autreSource: jeuEurostat('demo_pjangroup', 'population par âge'),
      periode: { debut: annee, fin: annee },
      limite: "Sans le sport scolaire et universitaire. Un enfant inscrit dans deux clubs compte deux fois : le chiffre dépasse donc la part d'enfants inscrits.",
    },
    {
      ...commun,
      id: 'sport-equipements',
      titre: 'Quels équipements sportifs voit-on le plus ?',
      retenir: `La France compte ${nombre(somme(equipements.values()))} équipements sportifs. Les plus nombreux : ${familles.slice(0, 3).map((f) => `${f.x.replace('…', '').toLowerCase()} (${nombre(f.y)})`).join(', ')}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Équipements', axeX: 'Équipement', decimales: 0 },
      points: familles,
      source: EQUIPES,
      periode: { debut: anneeEnCours, fin: anneeEnCours },
      limite: 'Chaque court ou chaque terrain compte pour un équipement : un club de six courts de tennis en a six. « Sports de nature » : surtout des boucles de randonnée, des sites d’escalade et de spéléologie.',
    },
    {
      ...commun,
      id: 'sport-piscines',
      titre: 'Quand a-t-on construit les piscines ?',
      retenir: `${decennie.x} : c'est la période qui a vu naître le plus de bassins encore ouverts, ${nombre(decennie.y)}. ${nombre((100 * decennies.slice(0, 3).reduce((s, d) => s + d.y, 0)) / dates, '%')} des bassins datés ont été mis en service avant 1980.`,
      graphique: { type: 'barres', unite: '', mesure: 'Bassins de natation, selon leur mise en service', axeX: 'Décennie', decimales: 0 },
      points: decennies,
      source: EQUIPES,
      periode: { debut: anneeEnCours, fin: anneeEnCours },
      limite: `Une piscine peut avoir plusieurs bassins. Ceux qui ont fermé ne sont plus dans la liste, et beaucoup ont été rénovés depuis. ${nombre(bassins.get('') ?? 0)} bassins sans date ne figurent pas ici.`,
    },
    {
      ...commun,
      id: 'sport-europe',
      titre: 'Bouge-t-on assez ?',
      retenir: `En ${europe.annee}, ${nombre(europe.france.y, '%')} des habitants de la France faisaient au moins 150 minutes d'activité physique par semaine, la durée conseillée. La France est ${rang(europe.rang)} sur ${europe.pays} pays, entre ${nombre(europe.haut.y, '%')} (${europe.haut.x}) et ${nombre(europe.bas.y, '%')} (${europe.bas.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: "Part des habitants qui font au moins 150 minutes d'activité par semaine", axeX: 'Pays', decimales: 1 },
      points: europe.points.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: jeuEurostat('hlth_ehis_pe9e', 'activité physique favorable à la santé'),
      periode: { debut: europe.annee, fin: europe.annee },
      limite: "Personnes de 15 ans ou plus, d'après leurs réponses. Sport, loisirs actifs et trajets à vélo, sans les trajets à pied ni l'effort au travail. Le graphique montre les pays en tête et en queue du classement, la France et ses grands voisins.",
    },
    {
      ...commun,
      id: 'sport-associations',
      titre: "Combien d'associations naissent chaque année ?",
      retenir: `${nombre(derniere.y)} associations ont été créées en ${fin}, ${direEcart(avant.y, derniere.y, avant.x)}. ${record === derniere ? `C'est le nombre le plus élevé depuis ${debut}` : `Le nombre le plus élevé est celui de ${record.x} : ${nombre(record.y)}`}. En ${debut}, juste après la loi de 1901, il y en avait eu ${nombre(creations[0]!.y)}.`,
      graphique: { type: 'courbe', unite: '', mesure: "Associations créées dans l'année", axeX: 'Année', decimales: 0 },
      points: creations,
      source: JOURNAL,
      periode: { debut, fin },
      limite: "D'après les annonces du Journal officiel. L'annonce d'une création ne dit pas si l'association existe encore. L'Alsace et la Moselle, qui ont leur propre registre, n'y figurent presque pas.",
    },
    {
      ...commun,
      id: 'sport-projets',
      titre: 'Pourquoi crée-t-on une association ?',
      retenir: `Premier thème des associations créées en ${anneeProjets} : ${domaines[0]!.x.toLowerCase()}, avec ${nombre(domaines[0]!.y, '%')} des thèmes déclarés. Viennent ensuite ${domaines[1]!.x.toLowerCase()} (${nombre(domaines[1]!.y, '%')}) et ${domaines[2]!.x.toLowerCase()} (${nombre(domaines[2]!.y, '%')}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des thèmes déclarés', axeX: 'Domaine', decimales: 1 },
      points: domaines.map((d) => ({ x: d.x, y: arrondir(d.y, 1) })),
      source: JOURNAL,
      periode: { debut: anneeProjets, fin: anneeProjets },
      limite: "Une association peut déclarer plusieurs thèmes : elle compte alors plusieurs fois. Sans l'Alsace ni la Moselle, qui ont leur propre registre.",
    },
  ]
}

export const sport: Collecteur = {
  nom: 'sport',
  async collecter() {
    const jeu = await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${LICENCES}/`)).json()
    const { annee, url } = choisirParAnnee(jeu, /^lic-data-(\d{4})\.csv$/, 'licences').at(-1)!
    const associations = (par: string, ou = '', plusieurs = false) => compter(HOTE_JO, ASSOCIATIONS, { par, ou: CREATIONS + ou, plusieurs })
    const [licences, ages, equipements, bassins, activite, { naissances, anneeProjets, projets }] = await Promise.all([
      telecharger(url, { delai: 300_000 }).then((r) => compterLicences(lignesCsv(corps(r, 'licences'), { colonnes: COLONNES_LICENCES, quoi: 'licences', separateur: ';' }))),
      eurostat('statistics', 'demo_pjangroup', { geo: 'FR', sex: 'T', time: annee }),
      compter(HOTE_ES, DATA_ES, { par: 'equip_type_famille' }),
      compter(HOTE_ES, DATA_ES, { par: 'equip_service_date', ou: 'equip_type_famille="Bassin de natation"' }),
      eurostat('statistics', 'hlth_ehis_pe9e', { physact: 'MV_AERO', isced11: 'TOTAL', sex: 'T', age: 'TOTAL' }),
      associations('year(dateparution)').then(async (naissances) => {
        const anneeProjets = derniereAnneeClose(naissances)
        const projets = await associations('domaine_activite_libelle_categorise', ` and dateparution>=date'${anneeProjets}-01-01' and dateparution<date'${Number(anneeProjets) + 1}-01-01'`, true)
        return { naissances, anneeProjets, projets }
      }),
    ])
    return { questions: construireSport({ annee, licences, ages, equipements, bassins, activite, naissances, projets, anneeProjets, anneeEnCours: String(new Date().getFullYear()) }) }
  },
}
