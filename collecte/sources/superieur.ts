import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { nomPays } from '../../src/noms-pays.ts'
import { LICENCE_ETAT } from '../drees.ts'
import { ministere, texte, valeur, type Ligne } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { arrondir, liste, minimum } from '../phrases.ts'

const HOTE = 'data.enseignementsup-recherche.gouv.fr'
const EFFECTIFS = 'fr-esr-atlas_regional-effectifs-d-etudiants-inscrits'
const ETRANGERS = 'fr-esr-effectifs-d-etudiants-etrangers-france'
const THESES = 'fr-esr-effectifs-doctorants-docteurs-ecoles-doctorales-durees-these-domaines'
const source = (jeu: string, nom: string) => ({ nom: `Enseignement supérieur, ${nom}`, url: `https://${HOTE}/explore/dataset/${jeu}/`, licence: LICENCE_ETAT })

const RANGS = 10
/** En dessous, une année de soutenances est encore en cours de remontée. */
const PART_COMPLETE = 0.8

/** Intitulés du ministère trop longs pour un graphique. */
const DOMAINES: Record<string, string> = {
  'Mathématiques et leurs interactions': 'Mathématiques',
  "Sciences de la terre et de l'univers, espace": 'Terre, univers, espace',
  "Sciences et technologies de l'information et de la communication": 'Informatique et numérique',
  'Sciences agronomiques et écologiques': 'Agronomie et écologie',
  'Sciences de la société': 'Droit, économie et société',
  'Sciences humaines et humanités': 'Lettres et sciences humaines',
}

const derniere = (lignes: Ligne[], champ: string) => lignes.map((l) => texte(l, champ)).reduce((a, b) => (b > a ? b : a))
const exiger = (l: Ligne, champ: string, quoi: string) => {
  const n = valeur(l, champ)
  if (n === null) throw new Error(`${quoi} : ${champ} absent`)
  return n
}

export function construireSuperieur(effectifs: Ligne[], villes: Ligne[], pays: Ligne[], theses: Ligne[]): Question[] {
  const commun = { theme: 'superieur' as const }

  // Depuis 2015, le total compte deux fois les élèves de prépa inscrits à l'université, et ajoute les apprentis en BTS.
  const annees = effectifs.map((l) => {
    const x = texte(l, 'rentree')
    const [inscrits, sansDouble, apprentis] = ['inscrits', 'sans_double', 'apprentis'].map((c) => exiger(l, c, `étudiants ${x}`)) as [number, number, number]
    return { x, total: sansDouble || inscrits, apprentis }
  }).sort((a, b) => a.x.localeCompare(b.x))
  const comparables = annees.map(({ x, total, apprentis }) => ({ x, y: total - apprentis }))
  const [e0, e1, actuel] = [comparables[0]!, comparables.at(-1)!, annees.at(-1)!]
  const hausse = (100 * (e1.y - e0.y)) / e0.y
  const premiereAvec = annees.find((a) => a.apprentis > 0)?.x
  if (!premiereAvec || !actuel.apprentis) throw new Error(`étudiants ${actuel.x} : apprentis absents`)

  const rentreeVilles = derniere(villes, 'rentree')
  const unites = villes.filter((l) => l.rentree === rentreeVilles).map((l) => ({ x: texte(l, 'geo_nom'), y: valeur(l, 'etudiants') ?? 0 })).sort((a, b) => b.y - a.y).slice(0, RANGS)
  const totalVilles = annees.find((a) => a.x === rentreeVilles)?.total
  if (unites.length < RANGS || !totalVilles) throw new Error(`villes étudiantes : ${unites.length} agglomérations en ${rentreeVilles}`)

  const rentreePays = derniere(pays, 'rentree')
  const origines = pays
    .filter((l) => l.rentree === rentreePays && l.iso3)
    .flatMap((l) => {
      const y = valeur(l, 'total_mobiles')
      return y === null ? [] : [{ x: nomPays(texte(l, 'iso3')) ?? texte(l, 'name_fr'), y }]
    })
    .sort((a, b) => b.y - a.y)
    .slice(0, RANGS)
  const tous = pays.filter((l) => l.rentree === rentreePays).reduce((s, l) => s + (valeur(l, 'total_mobiles') ?? 0), 0)
  const troisPremiers = origines.slice(0, 3).reduce((s, o) => s + o.y, 0)
  if (origines.length < RANGS) throw new Error(`étudiants étrangers : ${origines.length} pays en ${rentreePays}`)

  const parAn = new Map<string, number>()
  for (const l of theses) parAn.set(texte(l, 'annee_soutenance'), (parAn.get(texte(l, 'annee_soutenance')) ?? 0) + (valeur(l, 'total') ?? 0))
  const completes = [...parAn].sort(([a], [b]) => b.localeCompare(a))
  const complete = completes.find(([, n], i) => i === completes.length - 1 || n >= PART_COMPLETE * completes[i + 1]![1])
  if (!complete) throw new Error('thèses : aucune année')
  const [anneeTheses, totalTheses] = complete
  const domaines = theses.filter((l) => l.annee_soutenance === anneeTheses).map((l) => {
    const domaine = texte(l, 'domaine_scientifique')
    const [total, femmes, hommes] = ['total', 'femmes', 'hommes'].map((c) => exiger(l, c, `thèses, ${domaine}`)) as [number, number, number]
    return { x: DOMAINES[domaine] ?? domaine, total, femmes, hommes }
  }).sort((a, b) => b.total - a.total)
  const femmes = domaines.reduce((s, d) => s + d.femmes, 0)
  const rares = minimum(domaines.map((d) => ({ x: d.x, y: (100 * d.femmes) / d.total })))
  const tete = domaines[0]!

  return [
    {
      ...commun,
      id: 'superieur-etudiants',
      titre: "Y a-t-il de plus en plus d'étudiants ?",
      retenir: `À la rentrée ${actuel.x}, la France compte ${nombre(actuel.total / 1e6, 'millions', 2)} d'étudiants, dont ${nombre(arrondir(actuel.apprentis / 1000) * 1000)} apprentis en BTS. Sans ces apprentis, c'est ${nombre(Math.abs(hausse), '%', 1)} de ${hausse < 0 ? 'moins' : 'plus'} qu'en ${e0.x}.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Étudiants inscrits, sans les apprentis en BTS', axeX: 'Rentrée' },
      points: comparables,
      source: source(EFFECTIFS, "effectifs d'étudiants"),
      periode: { debut: e0.x, fin: e1.x },
      limite: `Université, écoles, classes préparatoires, BTS. Les apprentis en BTS ne sont comptés que depuis ${premiereAvec} : la courbe les laisse de côté pour rester comparable. Les chiffres de la dernière rentrée peuvent encore être corrigés.`,
    },
    {
      ...commun,
      id: 'superieur-villes',
      titre: 'Où étudie-t-on ?',
      retenir: `À la rentrée ${rentreeVilles}, l'agglomération de ${unites[0]!.x} réunit ${nombre(unites[0]!.y)} étudiants, soit ${nombre((100 * unites[0]!.y) / totalVilles, '%', 1)} du total. Viennent ensuite ${liste(unites.slice(1, 3).map((v) => v.x))}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Étudiants inscrits', axeX: 'Ville' },
      points: unites,
      source: source(EFFECTIFS, "effectifs d'étudiants"),
      periode: { debut: rentreeVilles, fin: rentreeVilles },
      limite: "Villes et banlieues ensemble, au sens de l'Insee. Un étudiant est compté là où il est inscrit, pas là où il habite. Apprentis en BTS compris.",
    },
    {
      ...commun,
      id: 'superieur-pays',
      titre: "D'où viennent les étudiants étrangers ?",
      retenir: `À la rentrée ${rentreePays}, les trois premiers pays d'origine des étudiants venus étudier en France sont : ${origines[0]!.x} (${nombre(origines[0]!.y)}), ${origines[1]!.x} (${nombre(origines[1]!.y)}) et ${origines[2]!.x} (${nombre(origines[2]!.y)}). Ensemble, ils font ${nombre((100 * troisPremiers) / tous, '%', 1)} du total.`,
      graphique: { type: 'barres', unite: '', mesure: 'Étudiants venus étudier en France', axeX: 'Pays' },
      points: origines,
      source: source(ETRANGERS, 'étudiants étrangers'),
      periode: { debut: rentreePays, fin: rentreePays },
      limite: "Étudiants de nationalité étrangère qui ont fini le lycée hors de France ou obtenu un bac français à l'étranger. Ceux qui ont eu leur bac en France ne sont pas comptés.",
    },
    {
      ...commun,
      id: 'superieur-theses',
      titre: 'Sur quoi portent les thèses, et qui les écrit ?',
      retenir: `En ${anneeTheses}, ${nombre(totalTheses)} thèses ont été soutenues, dont ${nombre((100 * femmes) / totalTheses, '%', 1)} par des femmes. Premier domaine : « ${tete.x} », avec ${nombre(tete.total)} thèses. Celui où la part des femmes est la plus faible : « ${rares.x} » (${nombre(rares.y, '%', 1)}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Thèses soutenues', axeX: 'Discipline', decimales: 0 },
      points: domaines.flatMap((d) => [{ x: d.x, y: d.femmes, serie: 'Femmes' }, { x: d.x, y: d.hommes, serie: 'Hommes' }]),
      source: source(THESES, 'doctorants et docteurs'),
      periode: { debut: anneeTheses, fin: anneeTheses },
      limite: "Domaine déclaré par l'école doctorale. Le nombre de thèses ne dit rien de leur importance ni de leur qualité.",
    },
  ]
}

export const superieur: Collecteur = {
  nom: 'superieur',
  async collecter() {
    const TOTAL = "regroupement='TOTAL'"
    const effectifs = await ministere(HOTE, EFFECTIFS, { select: 'rentree, sum(effectif) as inscrits, sum(effectifhdccpge) as sans_double, sum(effectif_apprentis_en_sts) as apprentis', where: `niveau_geographique='Pays' and ${TOTAL}`, group_by: 'rentree' })
    const rentree = derniere(effectifs, 'rentree')
    const villes = await ministere(HOTE, EFFECTIFS, { select: 'rentree, geo_nom, sum(effectifhdccpge) as etudiants', where: `niveau_geographique='Unité urbaine' and ${TOTAL} and rentree='${rentree}'`, group_by: 'rentree, geo_nom' })
    const pays = await ministere(HOTE, ETRANGERS, { select: 'rentree, iso3, name_fr, total_mobiles' })
    const theses = await ministere(HOTE, THESES, { select: 'annee_soutenance, domaine_scientifique, sum(nombre_soutenances) as total, sum(nombre_soutenances_f) as femmes, sum(nombre_soutenances_h) as hommes', group_by: 'annee_soutenance, domaine_scientifique' })
    return { questions: construireSuperieur(effectifs, villes, pays, theses) }
  },
}
