import { parse } from 'csv-parse/sync'
import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { lireFeuilles, type Tableau } from '../classeurs.ts'
import { choisirFichier, choisirParAnnee, jeuDatagouv } from '../datagouv.ts'
import { eurostat, lireLignes, texte, type Observation } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { choisir, direProvisoire, exigerDepartements, jeuEurostat, nomDepartement, palmares, parPeriode } from '../organismes.ts'
import { arrondir, direEcart, evolution, extremes, liste, maximum, minimum } from '../phrases.ts'
import { compterIncendies, dernieresInterventions, reperer, type Incendies, type Interventions } from '../pompiers.ts'

const COUPURE = 5
const [DELINQUANCE, POMPIERS, FEMMES] = ['621df2954fa5a3b5a023e23c', '53699736a3a729239d204c29', '5369953da3a729239d20467c']
const CAMBRIOLAGES = 'Cambriolages de logement'
/** Série, indicateurs du ministère, puis nom dans une phrase. */
const DELITS: [serie: string, indicateurs: string[], phrase: string][] = [
  ['Violences physiques', ['Violences physiques intrafamiliales', 'Violences physiques hors cadre familial'], 'les violences physiques'],
  ['Escroqueries', ['Escroqueries et fraudes aux moyens de paiement'], 'les escroqueries'],
  ['Cambriolages', [CAMBRIOLAGES], 'les cambriolages'],
  ['Violences sexuelles', ['Violences sexuelles'], 'les violences sexuelles'],
]
const GRADES = ['Officiers', 'Sous-officiers', 'Militaires du rang']
const ZONES: [geo: string, nom: string][] = [['FR', 'France'], ['EU27_2020', 'Union européenne']]

export interface SourcesSecurite {
  /** Base départementale de la délinquance enregistrée, en CSV. */
  delinquance: string
  homicides: Observation[]
  quartier: Observation[]
  interventions: Interventions
  incendies: Incendies[]
  defense: Observation[]
  militaires: Tableau
}

interface Fait {
  departement: string
  annee: string
  indicateur: string
  nombre: number
  taux: number
  logements: number
}
function lireFaits(csv: string): Fait[] {
  const brutes = lireLignes(parse(csv, { bom: true, columns: true, skip_empty_lines: true, delimiter: ';' }), ['Code_departement', 'annee', 'indicateur', 'nombre', 'taux_pour_mille', 'insee_log'], 'délinquance')
  return brutes.map((l) => {
    const lire = (champ: string) => {
      const n = Number(texte(l, champ).replace(',', '.'))
      if (!Number.isFinite(n)) throw new Error(`délinquance : ${champ} illisible « ${String(l[champ])} »`)
      return n
    }
    return { departement: texte(l, 'Code_departement'), annee: texte(l, 'annee'), indicateur: texte(l, 'indicateur'), nombre: lire('nombre'), taux: lire('taux_pour_mille'), logements: lire('insee_log') }
  })
}

function cambriolagesParDepartement(faits: Fait[], annee: string): { x: string; y: number }[] {
  const points = faits.filter((f) => f.annee === annee && f.indicateur === CAMBRIOLAGES).flatMap((f) => {
    const x = nomDepartement(f.departement)
    if (Math.abs((1000 * f.nombre) / f.logements - f.taux) > 0.01 * f.taux) throw new Error(`cambriolages : taux incohérent (${f.departement})`)
    return x ? [{ x, y: f.taux }] : []
  })
  exigerDepartements(points.map((p) => p.x), 'cambriolages')
  return points
}

/** Les années sont dans la deuxième ligne, une catégorie de militaires par ligne ensuite. */
function feminisation(feuille: Tableau, categorie: string): { x: string; y: number }[] {
  const annees = feuille.find((l) => l.filter((v) => typeof v === 'number' && v > 1990 && v < 2100).length > 5)
  const ligne = feuille.find((l) => l[0] === categorie)
  if (!annees || !ligne) throw new Error(`militaires : « ${categorie} » absent`)
  const illisible = ligne.find((v, i) => typeof annees[i] === 'number' && typeof v === 'string' && v.trim() !== '')
  if (illisible !== undefined) throw new Error(`militaires : valeur illisible « ${String(illisible)} » (${categorie})`)
  const points = annees.flatMap((a, i) => (typeof a === 'number' && typeof ligne[i] === 'number' ? [{ x: String(a), y: 100 * ligne[i] }] : []))
  if (points.length < 2) throw new Error(`militaires : « ${categorie} » sans valeur`)
  return points
}

const SAUT = 3
/** Une valeur loin de ses deux voisines, alors qu'elles sont proches entre elles : sans doute une faute de saisie. */
const pointesIsolees = <T extends { y: number }>(points: T[]): T[] =>
  points.filter((p, i) => {
    const [avant, apres] = [points[i - 1], points[i + 1]]
    return avant && apres && Math.abs(avant.y - apres.y) < 1 && Math.min(Math.abs(p.y - avant.y), Math.abs(p.y - apres.y)) > SAUT
  })

/** « 2008 à 2010, 2013 » */
function direAnnees(annees: string[]): string {
  const suites: string[][] = []
  for (const a of annees) {
    const suite = suites.at(-1)
    if (suite && Number(a) === Number(suite.at(-1)) + 1) suite.push(a)
    else suites.push([a])
  }
  return suites.map((s) => (s.length > 1 ? `${s[0]} à ${s.at(-1)}` : s[0])).join(', ')
}

export function construireSecurite({ delinquance, homicides, quartier, interventions, incendies, defense, militaires }: SourcesSecurite): Question[] {
  const commun = { theme: 'securite' as const }
  const ENREGISTREE = jeuDatagouv(DELINQUANCE, "Ministère de l'Intérieur, délinquance enregistrée par la police et la gendarmerie")
  const SECOURS = jeuDatagouv(POMPIERS, "Ministère de l'Intérieur, interventions des services d'incendie et de secours")

  const faits = lireFaits(delinquance)
  const annees = [...new Set(faits.map((f) => f.annee))].sort()
  const [debut, fin] = [annees[0]!, annees.at(-1)!]
  const delits = DELITS.map(([serie, indicateurs, phrase]) => ({
    phrase,
    points: annees.map((x) => {
      const y = indicateurs.reduce((s, indicateur) => {
        const lignes = faits.filter((f) => f.annee === x && f.indicateur === indicateur)
        if (!lignes.length) throw new Error(`délinquance : « ${indicateur} » absent en ${x}`)
        return s + lignes.reduce((t, f) => t + f.nombre, 0)
      }, 0)
      return { x, y, serie }
    }),
  })).map((d) => ({ ...d, avant: d.points[0]!.y, apres: d.points.at(-1)!.y }))
  const parEcart = [...delits].sort((a, b) => b.apres / b.avant - a.apres / a.avant)
  const [monte, descend] = [parEcart[0]!, parEcart.at(-1)!]
  const dire = (d: typeof monte) => direEcart(d.avant, d.apres, debut)
  const baisse = evolution(descend.avant, descend.apres) === 'baisse' ? ` À l'inverse, ${descend.phrase} reculent : ${dire(descend)}.` : ''

  const logements = cambriolagesParDepartement(faits, fin)
  const [haut, bas] = [maximum(logements), minimum(logements)]
  const h = palmares(homicides, 'homicides')

  const deuxZones = (observations: Observation[], quoi: string) => ZONES.map(([geo, serie]) => parPeriode(choisir(observations, { geo }), `${quoi} (${serie})`).map((p) => ({ ...p, serie })))
  const [chezNous, union] = deuxZones(quartier, 'quartier')
  const [quartierDebut, quartierFin] = [chezNous![0]!, chezNous!.at(-1)!]
  const quartierUnion = union!.find((p) => p.x === quartierFin.x)

  const { motifs, total } = interventions
  const secours = motifs.get('Malaises, accidents et blessures')! + motifs.get('Personnes à relever ou à rechercher')!
  const feux = [...incendies].sort((a, b) => a.annee.localeCompare(b.annee))
  const [feuxDebut, feuxFin] = [feux[0], feux.at(-1)]
  if (!feuxDebut || !feuxFin || feuxDebut === feuxFin) throw new Error('pompiers : une seule année')
  const record = feux.reduce((a, b) => (b.incendies > a.incendies ? b : a))
  const manques = [...new Set(feux.flatMap((f) => f.absents))].map((nom) => `${nom} (${direAnnees(feux.filter((f) => f.absents.includes(nom)).map((f) => f.annee))})`)

  const [armee, armeeUnion] = deuxZones(defense, 'défense')
  const [armeeDebut, armeeFin, creux] = [armee![0]!, armee!.at(-1)!, minimum(armee!)]
  const armeeUnionFin = armeeUnion!.find((p) => p.x === armeeFin.x)
  const provisoires = choisir(defense, { geo: 'FR' }).filter((o) => o.y !== null && o.dims.OBS_FLAG?.includes('p')).map((o) => o.dims.time!)
  const ensemble = feminisation(militaires, 'Ensemble des militaires')
  const grades = GRADES.map((serie) => feminisation(militaires, serie).map((p) => ({ ...p, serie })))
  const douteux = grades.flatMap(pointesIsolees).map((p) => `« ${p.serie.toLowerCase()} » en ${p.x} (${nombre(p.y, '%', 1)})`)
  const [femmesDebut, femmesFin] = [ensemble[0]!, ensemble.at(-1)!]

  return [
    {
      ...commun,
      id: 'securite-delits',
      titre: 'Quelles infractions augmentent ?',
      retenir: `${evolution(monte.avant, monte.apres) === 'hausse' ? `Parmi ces quatre types d'infractions, ce sont ${monte.phrase} qui augmentent le plus : ${nombre(monte.apres)} victimes ou faits enregistrés en ${fin}, ${dire(monte)}.` : `Aucun de ces quatre types d'infractions n'augmente entre ${debut} et ${fin}.`}${baisse}`,
      graphique: { type: 'courbe', unite: '', mesure: "Victimes ou faits enregistrés dans l'année", axeX: 'Année', decimales: 0 },
      points: delits.flatMap((d) => d.points),
      source: ENREGISTREE,
      periode: { debut, fin },
      limite: "Faits enregistrés par la police et la gendarmerie, pas tous les faits commis : beaucoup de victimes ne portent pas plainte. Une hausse peut donc aussi venir de plaintes plus fréquentes, ou de faits anciens signalés plus tard. Quatre types d'infractions choisis parmi une quinzaine.",
    },
    {
      ...commun,
      id: 'securite-cambriolages',
      titre: 'Où cambriole-t-on le plus ?',
      retenir: `En ${fin}, la police et la gendarmerie ont enregistré de ${nombre(bas.y, undefined, 1)} (${bas.x}) à ${nombre(haut.y, undefined, 1)} cambriolages (${haut.x}) pour 1 000 logements.`,
      graphique: { type: 'barres', unite: '', mesure: 'Cambriolages enregistrés pour 1 000 logements', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(logements, COUPURE, 1),
      source: ENREGISTREE,
      periode: { debut: fin, fin },
      limite: `Les ${COUPURE} taux les plus forts et les ${COUPURE} plus faibles, tentatives comprises. Les résidences secondaires comptent parmi les logements : elles font baisser le taux là où elles sont nombreuses.`,
    },
    {
      ...commun,
      id: 'securite-homicides',
      titre: "Tue-t-on plus en France qu'ailleurs en Europe ?",
      retenir: `En ${h.annee}, la police et la gendarmerie ont enregistré ${nombre(h.france.y, 'homicide', 1)}${h.france.y >= 2 ? 's' : ''} pour 100 000 habitants en France. ${h.rang === 1 ? `C'est le taux le plus élevé des ${h.pays} pays comparés` : `La France est ${h.rang}e sur ${h.pays} pays, du taux le plus élevé au plus faible`}. Le taux va de ${nombre(h.bas.y, undefined, 1)} (${h.bas.x}) à ${nombre(h.haut.y, undefined, 1)} (${h.haut.x}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Homicides enregistrés pour 100 000 habitants', axeX: 'Pays', decimales: 1 },
      points: h.points.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: jeuEurostat('crim_off_cat', 'infractions enregistrées par la police'),
      periode: { debut: h.annee, fin: h.annee },
      limite: 'Meurtres, assassinats et violences volontaires qui ont causé la mort, sans les tentatives. Le graphique montre les pays en tête et en queue du classement, la France et ses grands voisins. Dans un petit pays, quelques cas de plus changent beaucoup le taux.',
    },
    {
      ...commun,
      id: 'securite-quartier',
      titre: 'Se plaint-on de la délinquance près de chez soi ?',
      retenir: `${nombre(quartierFin.y, '%', 1)} des habitants de la France disent en ${quartierFin.x} que la délinquance, la violence ou le vandalisme posent problème autour de leur logement, contre ${nombre(quartierDebut.y, '%', 1)} en ${quartierDebut.x}.${quartierUnion ? ` Dans l'Union européenne, la part est de ${nombre(quartierUnion.y, '%', 1)}.` : ''}`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part des habitants qui signalent ce problème', axeX: 'Année', decimales: 1 },
      points: [...chezNous!, ...union!],
      source: jeuEurostat('sdg_16_20', 'délinquance, violence ou vandalisme signalés près du logement'),
      periode: { debut: quartierDebut.x, fin: quartierFin.x },
      limite: "C'est ce que disent les personnes interrogées, pas un nombre de faits. La question n'est plus posée chaque année depuis 2020, et l'enquête a changé en France cette année-là.",
    },
    {
      ...commun,
      id: 'securite-pompiers',
      titre: 'Pourquoi appelle-t-on les pompiers ?',
      retenir: `En ${interventions.annee}, les pompiers sont intervenus ${nombre(total / 1e6, 'millions', 1)} de fois : ${nombre((100 * secours) / total, '%')} pour porter secours à une personne, ${nombre((100 * motifs.get('Incendies')!) / total, '%')} pour un incendie. Ils se sont aussi déplacés ${nombre(interventions.guepes)} fois pour des guêpes, des frelons ou des abeilles.`,
      graphique: { type: 'barres', unite: '', mesure: "Milliers d'interventions dans l'année", axeX: "Motif d'appel", decimales: 0 },
      points: [...motifs].map(([x, y]) => ({ x, y: arrondir(y / 1000) })).sort((a, b) => Number(a.x === 'Autres') - Number(b.x === 'Autres') || b.y - a.y),
      source: SECOURS,
      periode: { debut: interventions.annee, fin: interventions.annee },
      limite: 'Outre-mer compris, avec Paris et Marseille, où les pompiers sont des militaires. « Autres » : fausses alertes, routes à dégager, surveillance…',
    },
    {
      ...commun,
      id: 'securite-incendies',
      titre: "Y a-t-il plus d'incendies qu'avant ?",
      retenir: `Les pompiers sont intervenus sur ${nombre(feuxFin.incendies)} incendies en ${feuxFin.annee}, ${direEcart(feuxDebut.incendies, feuxFin.incendies, feuxDebut.annee)}. ${record === feuxFin ? `C'est le nombre le plus élevé depuis ${feuxDebut.annee}.` : `Le nombre le plus élevé depuis ${feuxDebut.annee} est celui de ${record.annee} : ${nombre(record.incendies)}.`}`,
      graphique: { type: 'courbe', unite: '', mesure: "Incendies dans l'année", axeX: 'Année', decimales: 0 },
      points: feux.map((f) => ({ x: f.annee, y: f.incendies })),
      source: SECOURS,
      periode: { debut: feuxDebut.annee, fin: feuxFin.annee },
      limite: `Feux de logements, de véhicules, de végétation, de poubelles…, quelle que soit leur taille : ce nombre ne dit pas quelle surface a brûlé.${manques.length ? ` Chiffres manquants : ${manques.join(', ')}.` : ''}`,
    },
    {
      ...commun,
      id: 'securite-defense',
      titre: "Dépense-t-on plus pour l'armée ?",
      retenir: `La France a consacré ${nombre(armeeFin.y, '%', 1)} de sa richesse à la défense en ${armeeFin.x}, contre ${nombre(armeeDebut.y, '%', 1)} en ${armeeDebut.x}. Entre les deux, la part n'est jamais descendue sous ${nombre(creux.y, '%', 1)}.${armeeUnionFin ? ` La moyenne de l'Union européenne est de ${nombre(armeeUnionFin.y, '%', 1)}.` : ''}`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Dépenses publiques de défense, en part du PIB', axeX: 'Année', decimales: 1 },
      points: [...armee!, ...armeeUnion!],
      source: jeuEurostat('gov_10a_exp', 'dépenses publiques par fonction'),
      periode: { debut: armeeDebut.x, fin: armeeFin.x },
      limite: `Le PIB est la richesse produite en un an. Ce calcul n'est pas celui de l'Otan, qui ajoute par exemple les pensions des militaires et donne un chiffre plus élevé.${direProvisoire(provisoires)}`,
    },
    {
      ...commun,
      id: 'securite-femmes',
      titre: "Combien de femmes dans l'armée ?",
      retenir: `Les femmes sont ${nombre(femmesFin.y, '%', 1)} des militaires en ${femmesFin.x}, contre ${nombre(femmesDebut.y, '%', 1)} en ${femmesDebut.x}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part de femmes, selon le grade', axeX: 'Année', decimales: 1 },
      points: grades.flat().map((p) => ({ ...p, y: arrondir(p.y, 1) })),
      source: jeuDatagouv(FEMMES, 'Ministère des Armées, féminisation des militaires'),
      periode: { debut: femmesDebut.x, fin: femmesFin.x },
      limite: `Militaires de carrière ou sous contrat. Depuis 2009, la plupart des gendarmes, payés par le ministère de l'Intérieur, ne sont plus comptés.${douteux.length ? ` À prendre avec prudence, car très éloigné des années voisines dans le fichier d'origine : ${liste(douteux)}.` : ''}`,
    },
  ]
}

const jeu = async (id: string) => (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${id}/`)).json()
const tampon = async (url: string) => Buffer.from(await (await telecharger(url, { delai: 120_000 })).arrayBuffer())

export const securite: Collecteur = {
  nom: 'securite',
  async collecter() {
    const [base, secours, femmes] = await Promise.all([DELINQUANCE, POMPIERS, FEMMES].map(jeu))
    const parAn = choisirParAnnee(secours, /^interventions-SIS-(\d{4})$/i, 'pompiers')
    const [delinquance, homicides, quartier, fichiers, defense, militaires] = await Promise.all([
      telecharger(choisirParAnnee(base, /\/donnee-dep-data\.gouv-(\d{4})-[^/]*\.csv$/, 'délinquance').at(-1)!.url, { delai: 120_000 }).then((r) => r.text()),
      eurostat('statistics', 'crim_off_cat', { iccs: 'ICCS0101', unit: 'P_HTHAB', sinceTimePeriod: String(new Date().getFullYear() - 5) }),
      eurostat('statistics', 'sdg_16_20', { geo: ZONES.map(([geo]) => geo), rskpovth: 'TOTAL' }),
      Promise.all(parAn.map(({ url }) => tampon(url))),
      eurostat('statistics', 'gov_10a_exp', { geo: ZONES.map(([geo]) => geo), cofog99: 'GF02', unit: 'PC_GDP', sector: 'S13', na_item: 'TE' }),
      tampon(choisirFichier(femmes, /feminisation-des-militaires[^/]*\.xlsx?$/, 'militaires')),
    ])
    return {
      questions: construireSecurite({
        delinquance, homicides, quartier, defense, interventions: dernieresInterventions(fichiers), incendies: reperer(fichiers.map(compterIncendies)),
        militaires: lireFeuilles(militaires, ['Militaires']).Militaires!,
      }),
    }
  },
}
