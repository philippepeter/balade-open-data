import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { choisirFichier, corps, dernierFichier, jeuDatagouv, lignesCsv } from '../datagouv.ts'
import { COLONNES_LISTES, COLONNES_VOTES, compterListes, compterVotes, departementDe, dernier, regrouperElections, retenir, scrutinsDe, type Bureaux, type Listes, type Scrutin } from '../elections.ts'
import { compterMaires, compterRessources, partDesFemmes, type Maires, type Ressources } from '../elus.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { exigerDepartements, nomDepartement } from '../organismes.ts'
import { arrondir, extremes, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const [RESULTATS, ELUS, PARTIS] = ['6481e741d4cf002ec0efec9d', '5c34c4d1634f4173183a64f1', '53699158a3a729239d203c2f']
const FICHIERS = 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/elections'
const TYPES: [type: string, serie: string][] = [['pres', 'Présidentielle'], ['legi', 'Législatives'], ['euro', 'Européennes'], ['muni', 'Municipales']]
/** Fichier, nom sur le graphique, puis dans une phrase. */
const MANDATS: [cle: string, nom: string, parmi: string][] = [
  ['cd', 'Conseils départementaux', 'dans les conseils départementaux'],
  ['cr', 'Conseils régionaux', 'dans les conseils régionaux'],
  ['cm', 'Conseils municipaux', 'dans les conseils municipaux'],
  ['sen', 'Sénat', 'au Sénat'],
  ['dep', 'Assemblée nationale', "à l'Assemblée nationale"],
  ['mai', 'Maires', 'parmi les maires'],
]
const AVANCES: [max: number, nom: string][] = [[0, 'Égalité'], [1, '1 voix'], [5, '2 à 5 voix'], [10, '6 à 10 voix']]

export interface SourcesElections {
  scrutins: Map<string, Scrutin>
  listes: Listes
  maires: Maires
  /** Mois du répertoire des élus. */
  mois: string
  /** Part de femmes, par mandat. */
  femmes: Map<string, number>
  partis: Ressources
}

const participation = ({ votants, inscrits }: Pick<Bureaux, 'votants' | 'inscrits'>) => (100 * votants) / inscrits

function parDepartement({ communes }: Scrutin): { x: string; y: number }[] {
  const totaux = new Map<string, { votants: number; inscrits: number }>()
  for (const [code, c] of communes) {
    const departement = departementDe(code)
    if (!departement) continue
    const t = totaux.get(departement) ?? { votants: 0, inscrits: 0 }
    totaux.set(departement, { votants: t.votants + c.votants, inscrits: t.inscrits + c.inscrits })
  }
  const points = [...totaux].map(([code, t]) => ({ x: nomDepartement(code)!, y: participation(t) }))
  exigerDepartements(points.map((p) => p.x), 'participation')
  return points
}

export function construireElections({ scrutins, listes, maires, mois, femmes, partis }: SourcesElections): Question[] {
  const commun = { theme: 'elections' as const }
  const VOTES = jeuDatagouv(RESULTATS, "résultats des élections, d'après le ministère de l'Intérieur")
  const REPERTOIRE = jeuDatagouv(ELUS, "Ministère de l'Intérieur, répertoire national des élus")

  const series = TYPES.map(([type, serie]) => {
    const points = scrutinsDe(scrutins, type, 1).map((s) => ({ x: s.annee, y: participation(s.france), serie }))
    if (points.length < 2) throw new Error(`élections : ${points.length} élection « ${type} » seulement`)
    return points
  })
  const annees = series.flat().map((p) => p.x).sort()
  const [presidentielles, legislatives, europeennes, municipales] = series.map((points) => ({ dernier: points.at(-1)!, record: maximum(points) }))
  const pres = presidentielles!
  const contre = pres.record.x === pres.dernier.x ? `la plus forte participation depuis ${series[0]![0]!.x}` : `contre ${nombre(pres.record.y, '%', 1)} en ${pres.record.x}, le record depuis ${series[0]![0]!.x}`
  const dire = ({ dernier: d }: { dernier: { x: string; y: number } }) => `${nombre(d.y, '%', 1)} aux dernières`

  const derniere = dernier(scrutins, 'pres', 1)
  const departements = parDepartement(derniere)
  const [haut, bas] = [maximum(departements), minimum(departements)]

  const secondsTours = scrutinsDe(scrutins, 'pres', 2)
  const partiel = secondsTours.find((s) => s.blancsPartiels)
  if (partiel) throw new Error(`élections : votes blancs incomplets au second tour de ${partiel.annee}`)
  const blancs = secondsTours.map(({ annee, france: f }) => ({ x: annee, y: (100 * ((f.blancs ?? 0) + f.nuls)) / f.votants, france: f }))
  if (blancs.length < 2) throw new Error('élections : seconds tours de la présidentielle absents')
  const [blancsFin, blancsRecord] = [blancs.at(-1)!, maximum(blancs)]
  const { blancs: seuls, nuls, votants } = blancsFin.france
  const detail = seuls === null ? '' : ` : ${nombre((100 * seuls) / votants, '%', 1)} de blancs et ${nombre((100 * nuls) / votants, '%', 1)} de nuls`

  const duels = [...listes.communes.values()]
  const parListes = [1, 2, 3, 4, 5].map((n) => ({
    x: n === 5 ? '5 listes ou plus' : `${n} liste${n > 1 ? 's' : ''}`,
    y: (100 * duels.filter((d) => (n === 5 ? d.listes >= 5 : d.listes === n)).length) / duels.length,
  }))
  const seules = duels.filter((d) => d.listes === 1).length
  const ecarts = duels.flatMap((d) => (d.ecart === null ? [] : [d.ecart]))
  const avances = AVANCES.map(([max, x], i) => ({ x, y: ecarts.filter((e) => e <= max && e > (AVANCES[i - 1]?.[0] ?? -1)).length }))
  const auPlus = (max: number) => ecarts.filter((e) => e <= max).length

  const mandats = MANDATS.map(([cle, x, parmi]) => {
    const y = femmes.get(cle)
    if (y === undefined) throw new Error(`élus : ${x} absents`)
    return { x, y, parmi }
  })
  const [plus, moins] = [maximum(mandats), minimum(mandats)]
  const metiers = [...maires.metiers].map(([x, n]) => ({ x, y: (100 * n) / maires.total })).sort((a, b) => Number(a.x === 'Autres') - Number(b.x === 'Autres') || b.y - a.y)
  const [premier, deuxieme] = metiers
  const ouvriers = metiers.find((m) => m.x === 'Ouvriers')!
  const recettes = [...partis.ressources].map(([x, y]) => ({ x, y })).sort((a, b) => Number(a.x === 'Autres recettes') - Number(b.x === 'Autres recettes') || b.y - a.y)
  const etat = partis.ressources.get("Aide de l'État")!
  const millions = (euros: number) => nombre(euros / 1e6, 'millions', 1)

  return [
    {
      ...commun,
      id: 'elections-participation',
      titre: "Vote-t-on moins qu'avant ?",
      retenir: `À la présidentielle, ${nombre(pres.dernier.y, '%', 1)} des inscrits ont voté au premier tour en ${pres.dernier.x}, ${contre}. Au premier tour, la participation est de ${dire(legislatives!)} législatives (${legislatives!.dernier.x}), ${dire(municipales!)} municipales (${municipales!.dernier.x}) et ${dire(europeennes!)} européennes (${europeennes!.dernier.x}).`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part des inscrits qui votent au premier tour', axeX: 'Année', decimales: 1 },
      points: series.flat().map((p) => ({ ...p, y: arrondir(p.y, 1) })),
      source: VOTES,
      periode: { debut: annees[0]!, fin: annees.at(-1)! },
      limite: "Les personnes qui ne sont pas inscrites sur une liste électorale ne sont pas comptées. Avant 2012, une partie des votes de l'étranger et d'outre-mer manque dans le fichier : le chiffre peut s'écarter d'un point du résultat officiel. Les municipales d'avant 2014 n'y sont pas complètes, elles ne sont pas montrées.",
    },
    {
      ...commun,
      id: 'elections-departements',
      titre: 'Où vote-t-on le plus ?',
      retenir: `Au premier tour de la présidentielle de ${derniere.annee}, la participation va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des inscrits qui ont voté', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(departements, COUPURE, 1),
      source: VOTES,
      periode: { debut: derniere.annee, fin: derniere.annee },
      limite: `Les ${COUPURE} participations les plus fortes et les ${COUPURE} plus faibles. Les Français de l'étranger, la Nouvelle-Calédonie, la Polynésie française et les autres collectivités qui ne sont pas des départements ne sont pas classés.`,
    },
    {
      ...commun,
      id: 'elections-blancs',
      titre: 'Vote-t-on blanc ?',
      retenir: `Au second tour de la présidentielle de ${blancsFin.x}, ${nombre(blancsFin.y, '%', 1)} des votants ont mis dans l'urne un bulletin blanc ou nul${detail}. ${blancsRecord.x === blancsFin.x ? `C'est la part la plus forte depuis ${blancs[0]!.x}.` : `La part la plus forte depuis ${blancs[0]!.x} est celle de ${blancsRecord.x} : ${nombre(blancsRecord.y, '%', 1)}.`}`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part de votes blancs ou nuls au second tour de la présidentielle', axeX: 'Année', decimales: 1 },
      points: blancs.map((b) => ({ x: b.x, y: arrondir(b.y, 1) })),
      source: VOTES,
      periode: { debut: blancs[0]!.x, fin: blancsFin.x },
      limite: "Un bulletin déchiré ou annoté est nul, par exemple. Depuis 2014, les votes blancs sont comptés à part des nuls, mais ils ne changent pas le résultat de l'élection.",
    },
    {
      ...commun,
      id: 'elections-listes',
      titre: 'Avait-on le choix aux municipales ?',
      retenir: `Aux municipales de ${listes.annee}, une seule liste se présentait dans ${nombre(seules)} communes sur ${nombre(duels.length)}, soit ${nombre(parListes[0]!.y, '%')}. Il y avait au moins cinq listes dans ${nombre(parListes[4]!.y, '%', 1)} des communes.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des communes, selon le nombre de listes au premier tour', axeX: 'Nombre de listes', decimales: 1 },
      points: parListes.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: VOTES,
      periode: { debut: listes.annee, fin: listes.annee },
      limite: "Communes des 101 départements qui avaient au moins une liste. Depuis 2026, on vote partout pour des listes. Dans les communes de moins de 1 000 habitants, on votait avant pour des personnes : comparer avec 2020 n'aurait pas de sens.",
    },
    {
      ...commun,
      id: 'elections-une-voix',
      titre: 'Une voix peut-elle changer une élection ?',
      retenir: `Aux municipales de ${listes.annee}, ${nombre(auPlus(1))} communes se sont décidées à une voix près ou à égalité, et ${nombre(auPlus(10))} à dix voix au plus. Il y en avait ${nombre(ecarts.length)} où plusieurs listes s'affrontaient au tour décisif.`,
      graphique: { type: 'barres', unite: '', mesure: "Communes, selon l'avance de la liste gagnante", axeX: "Voix d'avance", decimales: 0 },
      points: avances,
      source: VOTES,
      periode: { debut: listes.annee, fin: listes.annee },
      limite: "Avance sur la deuxième liste, au tour qui a décidé de l'élection, dans les 101 départements. Quand deux listes arrivent à égalité au second tour, la loi donne la victoire à celle dont les candidats sont les plus âgés en moyenne.",
    },
    {
      ...commun,
      id: 'elections-femmes',
      titre: 'Quelle place ont les femmes parmi les élus ?',
      retenir: `En ${lirePeriode(mois)}, la part de femmes va de ${nombre(moins.y, '%', 1)} ${moins.parmi} à ${nombre(plus.y, '%', 1)} ${plus.parmi}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part de femmes parmi les élus', axeX: 'Mandat', decimales: 1 },
      points: mandats.sort((a, b) => b.y - a.y).map((m) => ({ x: m.x, y: arrondir(m.y, 1) })),
      source: REPERTOIRE,
      periode: { debut: mois, fin: mois },
      limite: "La loi impose autant de femmes que d'hommes sur les listes des élections régionales et municipales, et des duos d'une femme et d'un homme aux départementales. Elle ne dit rien du choix du maire par le conseil municipal.",
    },
    {
      ...commun,
      id: 'elections-maires',
      titre: 'Quel âge ont les maires ?',
      retenir: `En ${lirePeriode(mois)}, la moitié des ${nombre(maires.total)} maires ont ${nombre(maires.mediane, 'ans')} ou plus. ${nombre(maires.ages.get('Moins de 30 ans')!)} ont moins de 30 ans et ${nombre(maires.ages.get('80 ans ou plus')!)} ont 80 ans ou plus.`,
      graphique: { type: 'barres', unite: '', mesure: 'Nombre de maires', axeX: "Tranche d'âge", decimales: 0 },
      points: [...maires.ages].map(([x, y]) => ({ x, y })),
      source: REPERTOIRE,
      periode: { debut: mois, fin: mois },
      limite: "Âge au jour de la publication du répertoire, calculé à partir des dates de naissance puis compté par tranche : aucune donnée individuelle n'est gardée ici.",
    },
    {
      ...commun,
      id: 'elections-metiers',
      titre: 'Quel est le métier des maires ?',
      retenir: `En ${lirePeriode(mois)}, le premier groupe est « ${premier!.x.toLowerCase()} » (${nombre(premier!.y, '%', 1)} des maires), devant « ${deuxieme!.x.toLowerCase()} » (${nombre(deuxieme!.y, '%', 1)}). Les ouvriers sont ${nombre(ouvriers.y, '%', 1)}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des maires', axeX: 'Métier', decimales: 1 },
      points: metiers.map((m) => ({ x: m.x, y: arrondir(m.y, 1) })),
      source: REPERTOIRE,
      periode: { debut: mois, fin: mois },
      limite: "Métier déclaré par l'élu. Un retraité n'est pas compté dans son ancien métier. « Autres » : étudiants, personnes sans activité professionnelle et militaires du contingent.",
    },
    {
      ...commun,
      id: 'elections-partis',
      titre: "D'où vient l'argent des partis ?",
      retenir: `En ${partis.annee}, les ${nombre(partis.partis)} partis politiques qui ont déposé leurs comptes ont reçu ${millions(partis.total)} d'euros, dont ${millions(etat)} d'aide de l'État (${nombre((100 * etat) / partis.total, '%')}).`,
      graphique: { type: 'barres', unite: 'M€', mesure: 'Recettes de tous les partis', axeX: 'Ressource', decimales: 1 },
      points: recettes.map((r) => ({ x: r.x, y: arrondir(r.y / 1e6, 1) })),
      source: jeuDatagouv(PARTIS, 'Commission nationale des comptes de campagne et des financements politiques, comptes des partis'),
      periode: { debut: partis.annee, fin: partis.annee },
      limite: `L'aide de l'État dépend des voix obtenues aux législatives et du nombre de parlementaires. L'argent donné par un parti à un autre n'est pas additionné, pour ne pas le compter deux fois.${partis.ecartes ? ' Quelques comptes qui ne sont pas en euros sont laissés de côté.' : ''}`,
    },
  ]
}

const DELAI = 240_000
const quoi = 'élections'

async function elus() {
  const jeu = await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${ELUS}/`)).json()
  const adresse = (cle: string) => choisirFichier(jeu, new RegExp(`/elus-[a-z-]+-${cle}\\.csv$`), `élus (${cle})`)
  const [, annee, m, jour] = /\/(\d{4})(\d\d)(\d\d)-\d+\/[^/]+$/.exec(adresse('mai')) ?? []
  if (!annee) throw new Error('élus : date du fichier introuvable')
  const [parts, maires] = await Promise.all([
    Promise.all(MANDATS.map(async ([cle]) => {
      const flux = corps(await telecharger(adresse(cle), { delai: DELAI }), 'élus')
      return [cle, await partDesFemmes(lignesCsv(flux, { colonnes: ['Code sexe'], quoi: 'élus', separateur: ';' }))] as const
    })),
    telecharger(adresse('mai'), { delai: DELAI }).then((r) => r.text()),
  ])
  return { mois: `${annee}-${m}`, femmes: new Map(parts), maires: compterMaires(maires, `${annee}-${m}-${jour}`) }
}

export const elections: Collecteur = {
  nom: 'elections',
  async collecter() {
    const lire = async (fichier: string, colonnes: string[]) => lignesCsv(corps(await telecharger(`${FICHIERS}/${fichier}`, { delai: DELAI }), quoi), { colonnes, quoi, separateur: ';' })
    const [scrutins, listes, repertoire, partis] = await Promise.all([
      lire('general_results.csv', COLONNES_VOTES).then(compterVotes).then((s) => retenir(s)),
      lire('candidats_results.csv', COLONNES_LISTES).then(compterListes),
      elus(),
      dernierFichier(PARTIS, /^comptes_partis_exercice_\d{4}\.csv$/, 'comptes des partis').then(async (r) => compterRessources(await r.text())),
    ])
    const municipales = dernier(scrutins, 'muni', 1)
    if (listes.annee !== municipales.annee) throw new Error(`élections : listes de ${listes.annee}, votes de ${municipales.annee}`)
    return { questions: construireElections({ scrutins, listes, ...repertoire, partis }), documents: regrouperElections(municipales, dernier(scrutins, 'pres', 1), listes.communes) }
  },
}
