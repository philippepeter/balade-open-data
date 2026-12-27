import { parse } from 'csv-parse/sync'
import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { choisirFichier, jeuDatagouv } from '../datagouv.ts'
import { eurostat, lireLignes, texte, valeur, type Ligne, type Observation } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { jeuEurostat, palmares, type Palmares } from '../organismes.ts'
import { arrondir, liste, maximum } from '../phrases.ts'
import { choisirDensites, choisirInfractions, compterInfractions, lireDensites, nommerPrison, type Densites } from '../prisons.ts'

const [STOCKS, TAUX, MENSUEL, NATINF] = ['6af0887c9e28c81eb4b10052', '6af08dbbd098ad5b525346cb', '5369a048a3a729239d206322', '62c7daa168ebd3a2212821c5']
const DEBUT = '1990'
/** En dessous, quelques détenus de plus changent tout. */
const PLACES_MIN = 50
const RANGS = 10
const CHOIX = 'Le graphique montre les pays en tête et en queue du classement, la France et ses grands voisins.'
const AUTRES = 'Autres motifs'
const MOTIFS: Record<string, string> = {
  vols: 'Vols', 'autres atteintes biens': 'Escroqueries, dégradations et autres atteintes aux biens', 'homicide atteinte volontaire ayant entraine mort': 'Homicides',
  'violence contre personnes': 'Violences', 'autres atteintes personne': 'Autres atteintes aux personnes', 'atteinte legislation substances illicites': 'Stupéfiants',
  'viol agression sexuelle': 'Viols et agressions sexuelles', 'atteinte autorite etat': "Atteintes à l'autorité de l'État", 'circulation hors homicide blessures involontaires': 'Délits routiers', autres: AUTRES,
}

export interface SourcesJustice {
  /** Quatre séries du ministère, en CSV. */
  suivi: string
  capacite: string
  motifs: string
  ages: string
  densites: Densites
  infractions: { mois: string; familles: Map<string, number>; pigeons: boolean }
  depenses: Observation[]
  confiance: Observation[]
}

const lire = (csv: string, champs: string[], quoi: string): Ligne[] => lireLignes(parse(csv, { bom: true, columns: true, skip_empty_lines: true, delimiter: ';' }), champs, quoi)
const plein = (l: Ligne, champ: string, quoi: string): number => {
  const v = valeur(l, champ)
  if (v === null) throw new Error(`${quoi} : ${champ} absent`)
  return v
}
/** « De 25 à  moins de 30 ans » : 25 à 29 ans */
function nommerTranche(brut: string): string {
  const [, de, a] = /^De (\d+) à\s+moins de (\d+) ans$/.exec(brut) ?? []
  if (de) return `${de} à ${Number(a) - 1} ans`
  const [, plus] = /^(\d+) ans et plus$/.exec(brut) ?? []
  if (plus) return `${plus} ans ou plus`
  throw new Error(`âge des détenus : tranche inconnue « ${brut} »`)
}
const direRang = ({ rang, pays }: Palmares) => (rang === 1 ? `le chiffre le plus élevé des ${pays} pays comparés` : `${rang}e sur ${pays} pays`)

export function construireJustice({ suivi, capacite, densites, motifs, ages, infractions, depenses, confiance }: SourcesJustice): Question[] {
  const commun = { theme: 'justice' as const }
  const SERIES = jeuDatagouv(STOCKS, 'Ministère de la Justice, séries statistiques des personnes placées sous main de justice')
  const MOIS = jeuDatagouv(MENSUEL, 'Ministère de la Justice, statistique mensuelle de la population détenue')

  const prisons = lire(capacite, ['annee', 'personnes_ecrouees_non_detenues', 'personnes_detenues', 'capacite_operationnelle'], 'prisons')
    .filter((l) => texte(l, 'annee') >= DEBUT)
    .map((l) => ({ annee: texte(l, 'annee'), detenus: plein(l, 'personnes_detenues', 'prisons'), places: plein(l, 'capacite_operationnelle', 'prisons'), dehors: valeur(l, 'personnes_ecrouees_non_detenues') }))
  const [debut, fin] = [prisons[0], prisons.at(-1)]
  if (!debut || !fin || debut === fin) throw new Error('prisons : série trop courte')
  const pour100 = (p: typeof fin) => nombre((100 * p.detenus) / p.places)
  const suffisantes = prisons.filter((p) => p.detenus <= p.places).map((p) => p.annee)
  const assez = !suffisantes.length
    ? `Depuis ${debut.annee}, il n'y a jamais eu assez de places.`
    : `Depuis ${debut.annee}, les places ont suffi ${suffisantes.length === 1 ? 'une seule année' : `${suffisantes.length} années`} : ${liste(suffisantes)}.`

  const parPrison = new Map<string, Densites['quartiers'][number] & { taux: number }>()
  for (const x of densites.quartiers.filter((x) => x.places >= PLACES_MIN)) {
    const nom = nommerPrison(x.nom)
    const taux = (100 * x.detenus) / x.places
    if (taux > (parPrison.get(nom)?.taux ?? 0)) parPrison.set(nom, { ...x, nom, taux })
  }
  const pleines = [...parPrison.values()].sort((a, b) => b.taux - a.taux).slice(0, RANGS)
  if (pleines.length < RANGS) throw new Error(`prisons : ${pleines.length} établissements seulement`)
  const pire = pleines[0]!
  const serres = densites.quartiers.reduce((s, x) => s + x.detenus, 0)

  const condamnes = lire(motifs, ['date', 'infraction_principale', 'effectif'], 'motifs')
  const dateMotifs = condamnes.map((l) => texte(l, 'date')).reduce((a, b) => (b > a ? b : a))
  const derniers = condamnes.filter((l) => l.date === dateMotifs)
  const total = derniers.reduce((s, l) => s + plein(l, 'effectif', 'motifs'), 0)
  const parts = derniers.map((l) => {
    const x = MOTIFS[texte(l, 'infraction_principale')]
    if (!x) throw new Error(`motifs : « ${texte(l, 'infraction_principale')} » inconnu`)
    return { x, y: (100 * plein(l, 'effectif', 'motifs')) / total }
  }).sort((a, b) => Number(a.x === AUTRES) - Number(b.x === AUTRES) || b.y - a.y)
  const anneeMotifs = dateMotifs.slice(0, 4)

  const [H, F, T] = ['taux_hommes_detenus_pour_100000_habitants', 'taux_femmes_detenues_pour_100000_habitants', 'taux_total_detenus_pour_100000_habitants'] as const
  const lignesAges = lire(ages, ['date_reference', 'tranches_age', H, F, T], 'âge des détenus')
  const tous = lignesAges.find((l) => l.tranches_age === 'Total')
  if (!tous || new Set(lignesAges.map((l) => l.date_reference)).size !== 1) throw new Error('âge des détenus : total ou date introuvable')
  const anneeAges = texte(tous, 'date_reference').slice(0, 4)
  const tranches = lignesAges.filter((l) => l !== tous).map((l) => ({ x: nommerTranche(texte(l, 'tranches_age')), y: plein(l, T, 'âge des détenus') }))
  const pic = maximum(tranches)

  const milieu = new Map(lire(suivi, ['annee', 'personnes_suivies_milieu_ouvert'], 'milieu ouvert').map((l) => [texte(l, 'annee'), valeur(l, 'personnes_suivies_milieu_ouvert')]))
  const suivis = prisons.map((p) => ({ annee: p.annee, ouvert: milieu.get(p.annee) ?? null, dehors: p.dehors, detenus: p.detenus }))
  const complet = suivis.findLast((s) => s.ouvert !== null)
  if (!complet) throw new Error('milieu ouvert : aucune valeur')
  const SERIES_SUIVI: [serie: string, lire: (s: (typeof suivis)[number]) => number | null][] = [
    ['Suivies hors de prison', (s) => s.ouvert], ['En prison', (s) => s.detenus], ['Sous bracelet ou logées dehors', (s) => s.dehors],
  ]

  const [d, c] = [palmares(depenses, 'dépenses des tribunaux'), palmares(confiance, 'indépendance de la justice')]
  const familles = [...infractions.familles].map(([x, y]) => ({ x, y })).sort((a, b) => b.y - a.y)
  const nInfractions = familles.reduce((s, f) => s + f.y, 0)
  const deFamille = (nom: string) => nombre(infractions.familles.get(nom)!)

  return [
    {
      ...commun,
      id: 'justice-prisons',
      titre: 'Les prisons sont-elles pleines ?',
      retenir: `Au 1er janvier ${fin.annee}, ${nombre(fin.detenus)} personnes étaient détenues pour ${nombre(fin.places)} places, soit ${pour100(fin)} pour 100 places. ${assez}${densites.date > `${fin.annee}-01` ? ` Au 1er ${lirePeriode(densites.date)}, on comptait ${nombre(densites.detenus)} détenus.` : ''}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Personnes détenues et places, au 1er janvier', axeX: 'Année', decimales: 0 },
      points: (['Détenus', 'Places'] as const).flatMap((serie) => prisons.map((x) => ({ x: x.annee, y: serie === 'Détenus' ? x.detenus : x.places, serie }))),
      source: SERIES,
      autreSource: MOIS,
      periode: { debut: debut.annee, fin: fin.annee },
      limite: 'Places qui peuvent vraiment être utilisées, outre-mer compris. Les détenus sont les personnes qui dorment en prison, qu\'elles soient condamnées ou en attente de leur jugement.',
    },
    {
      ...commun,
      id: 'justice-etablissements',
      titre: 'Quelles prisons sont les plus pleines ?',
      retenir: `Parmi les quartiers d'au moins ${PLACES_MIN} places, le plus plein est celui de ${pire.nom} : ${nombre(pire.detenus)} détenus pour ${nombre(pire.places)} places au 1er ${lirePeriode(densites.date)}. En France, ${nombre(serres)} détenus sur ${nombre(densites.detenus)} vivent dans un quartier où il y a au moins 120 personnes pour 100 places.`,
      graphique: { type: 'barres', unite: '', mesure: 'Détenus pour 100 places', axeX: 'Prison', decimales: 0 },
      points: pleines.map((x) => ({ x: x.nom, y: arrondir(x.taux) })),
      source: MOIS,
      periode: { debut: densites.date, fin: densites.date },
      limite: `Une prison a souvent plusieurs quartiers : c'est le plus chargé de chacune qui est montré, s'il a au moins ${PLACES_MIN} places. Dans un quartier plus petit, quelques détenus de plus suffisent à changer le classement.`,
    },
    {
      ...commun,
      id: 'justice-motifs',
      titre: 'Pourquoi est-on en prison ?',
      retenir: `Au 1er janvier ${anneeMotifs}, le premier motif est « ${parts[0]!.x.toLowerCase()} » : ${nombre(parts[0]!.y, '%', 1)} des condamnés. Viennent ensuite « ${parts[1]!.x.toLowerCase()} » (${nombre(parts[1]!.y, '%', 1)}) et « ${parts[2]!.x.toLowerCase()} » (${nombre(parts[2]!.y, '%', 1)}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des condamnés, selon leur infraction principale', axeX: 'Motif', decimales: 1 },
      points: parts.map((x) => ({ x: x.x, y: arrondir(x.y, 1) })),
      source: SERIES,
      periode: { debut: anneeMotifs, fin: anneeMotifs },
      limite: "Condamnés en prison, mais aussi sous bracelet électronique. Les personnes qui attendent leur jugement ne sont pas comptées ici.",
    },
    {
      ...commun,
      id: 'justice-ages',
      titre: 'À quel âge va-t-on en prison ?',
      retenir: `Au 1er janvier ${anneeAges}, le taux le plus fort est celui des ${pic.x} : ${nombre(pic.y)} détenus pour 100 000 habitants de cet âge. Tous âges réunis, on compte ${nombre(plein(tous, H, 'âge des détenus'))} hommes détenus pour 100 000 hommes et ${nombre(plein(tous, F, 'âge des détenus'))} femmes pour 100 000 femmes.`,
      graphique: { type: 'barres', unite: '', mesure: 'Personnes détenues pour 100 000 habitants du même âge', axeX: "Tranche d'âge", decimales: 0 },
      points: tranches,
      source: jeuDatagouv(TAUX, 'Ministère de la Justice, taux de personnes détenues en France'),
      periode: { debut: anneeAges, fin: anneeAges },
      limite: "Avant 13 ans, on ne peut pas être mis en prison. Les personnes sous bracelet électronique ne sont pas comptées.",
    },
    {
      ...commun,
      id: 'justice-dehors',
      titre: 'Une peine se passe-t-elle toujours en prison ?',
      retenir: `En ${complet.annee}, ${nombre(complet.ouvert)} personnes sont suivies par la justice hors de prison, et ${nombre(complet.detenus)} sont en prison.${complet.dehors === null ? '' : ` ${nombre(complet.dehors)} autres purgent leur peine sous bracelet électronique ou logées à l'extérieur.`}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Personnes suivies par la justice, au 1er janvier', axeX: 'Année', decimales: 0 },
      points: SERIES_SUIVI.flatMap(([serie, lireSuivi]) => suivis.map((s) => ({ x: s.annee, y: lireSuivi(s), serie }))),
      source: SERIES,
      periode: { debut: debut.annee, fin: fin.annee },
      limite: "Hors de prison, il s'agit par exemple d'un sursis avec obligations, d'un travail d'intérêt général, d'une libération conditionnelle ou d'un contrôle avant le jugement, sous le suivi d'un service de l'État. Avant 2005, le bracelet n'est pas compté à part.",
    },
    {
      ...commun,
      id: 'justice-depenses',
      titre: 'Combien coûtent les tribunaux ?',
      retenir: `En ${d.annee}, la France a dépensé ${nombre(d.france.y, '€')} par habitant pour ses tribunaux${d.union === null ? '' : `, contre ${nombre(d.union, '€')} en moyenne dans l'Union européenne`} : ${direRang(d)}. La dépense va de ${nombre(d.bas.y, '€')} (${d.bas.x}) à ${nombre(d.haut.y, '€')} (${d.haut.x}).`,
      graphique: { type: 'barres', unite: '€', mesure: 'Dépense publique pour les tribunaux, par habitant', axeX: 'Pays', decimales: 0 },
      points: d.points.map((x) => ({ x: x.x, y: arrondir(x.y) })),
      source: jeuEurostat('sdg_16_30', 'dépenses publiques pour les tribunaux'),
      periode: { debut: d.annee, fin: d.annee },
      limite: `Tribunaux et aide juridique, sans la police ni les prisons. Les salaires et les prix ne sont pas les mêmes partout. ${CHOIX}${d.provisoire ? ' Chiffre provisoire pour la France.' : ''}`,
    },
    {
      ...commun,
      id: 'justice-confiance',
      titre: 'Croit-on la justice indépendante ?',
      retenir: `En ${c.annee}, ${nombre(c.france.y, '%')} des personnes interrogées en France jugent « plutôt bonne » ou « très bonne » l'indépendance de la justice${c.union === null ? '' : `, contre ${nombre(c.union, '%')} dans l'Union européenne`}. La part va de ${nombre(c.bas.y, '%')} (${c.bas.x}) à ${nombre(c.haut.y, '%')} (${c.haut.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: "Part des personnes qui jugent bonne l'indépendance des tribunaux", axeX: 'Pays', decimales: 0 },
      points: c.points.map((x) => ({ x: x.x, y: arrondir(x.y) })),
      source: jeuEurostat('sdg_16_40', "indépendance perçue de la justice"),
      periode: { debut: c.annee, fin: c.annee },
      limite: `Un sondage : il dit ce que les gens pensent, et ne mesure pas l'indépendance elle-même. ${CHOIX}`,
    },
    {
      ...commun,
      id: 'justice-infractions',
      titre: "Combien d'infractions existe-t-il ?",
      retenir: `En ${lirePeriode(infractions.mois)}, la liste du ministère de la Justice compte ${nombre(nInfractions)} infractions : ${deFamille('Délits')} délits, ${deFamille('Contraventions')} contraventions et ${deFamille('Crimes')} crimes.${infractions.pigeons ? ' On y trouve même le tir aux pigeons vivants.' : ''}`,
      graphique: { type: 'barres', unite: '', mesure: 'Infractions prévues par la loi et les règlements', axeX: 'Famille', decimales: 0 },
      points: familles,
      source: jeuDatagouv(NATINF, 'Ministère de la Justice, liste des infractions en vigueur (Natinf)'),
      periode: { debut: infractions.mois, fin: infractions.mois },
      limite: 'Une ligne par cas prévu par les textes : un même acte peut en occuper plusieurs, selon les circonstances. Une contravention est punie d\'une amende ; un délit peut l\'être de dix ans de prison au plus ; un crime est jugé par une cour d\'assises ou une cour criminelle.',
    },
  ]
}

const jeu = async (id: string) => (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${id}/`)).json()
const tampon = async (url: string) => Buffer.from(await (await telecharger(url, { delai: 120_000 })).arrayBuffer())

export const justice: Collecteur = {
  nom: 'justice',
  async collecter() {
    const [stocks, taux, mensuel, natinf] = await Promise.all([STOCKS, TAUX, MENSUEL, NATINF].map(jeu))
    const csv = async (d: unknown, nom: string) => (await telecharger(choisirFichier(d, new RegExp(`^${nom}\\.csv$`), nom))).text()
    const listeInfractions = choisirInfractions(natinf)
    const depuis = String(new Date().getFullYear() - 5)
    const [suivi, capacite, motifs, ages, densites, codes, depenses, confiance] = await Promise.all([
      csv(stocks, '01_evolution_personnes_sous_main_de_justice'),
      csv(stocks, '03_effectifs_capacite_densite_carcerale'),
      csv(stocks, '31b_condamnes_ecroues_par_infraction_depuis_2017'),
      csv(taux, '68_taux_personnes_detenues_par_age_sexe'),
      tampon(choisirDensites(mensuel)).then(lireDensites),
      tampon(listeInfractions.url).then(compterInfractions),
      eurostat('statistics', 'sdg_16_30', { unit: 'EUR_HAB', sinceTimePeriod: depuis }),
      eurostat('statistics', 'sdg_16_40', { lev_perc: 'VG_FG', sinceTimePeriod: depuis }),
    ])
    return { questions: construireJustice({ suivi, capacite, motifs, ages, densites, infractions: { mois: listeInfractions.mois, ...codes }, depenses, confiance }) }
  },
}
