import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { ecolab, jeuDatagouv, jeuEcolab } from '../datagouv.ts'
import { texte, valeur, type Ligne } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { exigerDepartements, nomDepartement } from '../organismes.ts'
import { arrondir, direEcart, extremes, liste, maximum, minimum } from '../phrases.ts'
import { telechargerPrelevements, type Mesures, type Prelevements } from '../robinet.ts'
import { ENGINS, telechargerSecours, type Secours } from '../secours.ts'

const COUPURE = 5
const SITES_MIN = 20
const EAU_PRELEVEE = '67cad6eb1b824c076b3a4b79'
const BAIGNADE = '6abb1e0fe7d91efae7139fe9'
/** Le producteur dit ses données « fiables jusqu'en 2020 » : les années suivantes attendent. */
const DERNIERE_FIABLE = '2020'

/** Nom sur le graphique, puis à quoi l'eau a servi. */
const USAGES: Record<string, [nom: string, suite: string]> = {
  'refroidissement des centrales électriques': ['Centrales électriques', 'pour refroidir des centrales électriques'],
  'eau potable': ['Eau potable', "pour l'eau potable"],
  'alimentation des canaux': ['Canaux', 'pour remplir des canaux'],
  agriculture: ['Agriculture', "pour l'agriculture"],
  'industrie et autres usages économiques': ['Industrie et autres', "pour l'industrie et d'autres activités"],
}

const part = ([mesures, hors]: Mesures) => (100 * hors) / mesures

/** Une année compte quand décembre y est, à peu près aussi rempli que les autres mois. */
const anneesPleines = (p: Prelevements) =>
  Object.keys(p).sort().filter((a) => {
    const { mois } = p[a]!
    return mois[11]! >= 0.5 * (mois.reduce((s, n) => s + n, 0) / 12)
  })

/** Années entières, de la première à la dernière, sans trou. */
function anneesDeSecours(secours: Secours): { x: string; y: number }[] {
  const toutes = Object.keys(secours).sort()
  const annees = toutes.filter((a, i) => {
    // Trois opérations seulement en 1984 : le registre commence vraiment l'année suivante.
    if (i === 0 && secours[a]!.total < secours[toutes[1]!]!.total / 2) return false
    return i < toutes.length - 1 || secours[a]!.dernierJour.endsWith('-12-31')
  })
  const trou = annees.find((a, i) => i > 0 && Number(a) !== Number(annees[i - 1]) + 1)
  if (trou) throw new Error(`secours en mer : année ${Number(trou) - 1} absente`)
  return annees.map((x) => ({ x, y: secours[x]!.total }))
}

export function construireEau(prelevements: Prelevements, usages: Ligne[], baignade: Ligne[], secours: Secours): Question[] {
  const commun = { theme: 'eau' as const }
  const CONTROLE = jeuDatagouv('6a19b9c37d14bf8843ad1596', "Ministère de la Santé, contrôle sanitaire de l'eau distribuée")

  const annees = anneesPleines(prelevements)
  if (annees.length < 2) throw new Error('eau du robinet : pas assez d\'années entières')
  const chimie = annees.map((x) => ({ x, y: part(prelevements[x]!.chimie) }))
  const [debut, fin] = [annees[0]!, annees.at(-1)!]
  const [microbesFin, chimieFin, pic] = [part(prelevements[fin]!.microbes), chimie.at(-1)!, maximum(chimie)]
  const robinet = Object.entries(prelevements[fin]!.departements).flatMap(([code, mesures]) => {
    const x = nomDepartement(code)
    return x ? [{ x, y: arrondir(part(mesures), 1) }] : []
  })
  exigerDepartements(robinet.map((d) => d.x), 'eau du robinet')
  const [haut, bas] = [maximum(robinet), minimum(robinet)]

  const volumes = new Map(Object.keys(USAGES).map((u) => [u, 0]))
  // L'eau saumâtre, pompée près des côtes par quelques centrales, n'est pas de l'eau douce.
  for (const l of usages.filter((u) => u.annee === DERNIERE_FIABLE && u.type_eau !== 'eaux saumâtres')) {
    const usage = texte(l, 'usage_eau')
    if (!volumes.has(usage)) throw new Error(`usages de l'eau : « ${usage} » inconnu`)
    volumes.set(usage, volumes.get(usage)! + (valeur(l, 'valeur') ?? 0))
  }
  const absent = [...volumes].find(([, v]) => !v)
  if (absent) throw new Error(`usages de l'eau : « ${absent[0]} » absent`)
  const classes = [...volumes].map(([usage, m3]) => ({ usage, y: m3 / 1e9 })).sort((a, b) => b.y - a.y)
  const total = classes.reduce((s, c) => s + c.y, 0)
  const servi = classes.slice(0, 3).map((c) => `${nombre((100 * c.y) / total, '%')} ${USAGES[c.usage]![1]}`)

  const saison = baignade.map((l) => texte(l, 'annee')).reduce((a, b) => (b > a ? b : a))
  const sites = Map.groupBy(baignade.filter((l) => l.annee === saison), (l) => nomDepartement(texte(l, 'code')) ?? '')
  exigerDepartements([...sites.keys()], 'baignade')
  const compter = (lignes: Ligne[], qualite?: string) =>
    lignes.reduce((s, l) => s + (l.niveau_qualite_eau_baignade !== 'Non classé' && (!qualite || l.niveau_qualite_eau_baignade === qualite) ? (valeur(l, 'valeur') ?? 0) : 0), 0)
  const plages = [...sites].filter(([, l]) => compter(l) >= SITES_MIN).map(([x, l]) => ({ x, y: arrondir((100 * compter(l, 'Excellente')) / compter(l), 1) }))
  const [propre, moins] = [maximum(plages), minimum(plages)]
  const tous = [...sites.values()].flat()

  const operations = anneesDeSecours(secours)
  const [avant, apres] = [operations[0]!, operations.at(-1)!]
  const engins = Object.entries(ENGINS).map(([cle, x]) => ({ x, y: secours[apres.x]!.engins[cle]! })).sort((a, b) => b.y - a.y)
  const CROSS = jeuDatagouv('5b320fa7c751df1d7a4febae', 'Affaires maritimes, opérations coordonnées par les CROSS')

  return [
    {
      ...commun,
      id: 'eau-robinet',
      titre: "L'eau du robinet respecte-t-elle les limites ?",
      retenir: `En ${fin}, ${nombre(microbesFin, '%', 1)} des prélèvements dépassent une limite pour les microbes et ${nombre(chimieFin.y, '%', 1)} pour les substances chimiques. ${pic.x === fin ? `C'est le plus haut pour la chimie depuis ${debut}.` : `Pour la chimie, le plus haut était de ${nombre(pic.y, '%', 1)} en ${pic.x}.`}`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Prélèvements au-dessus d\'une limite', axeX: 'Année', decimales: 1 },
      points: annees.flatMap((x) => [{ x, y: arrondir(part(prelevements[x]!.microbes), 2), serie: 'Microbes' }, { x, y: arrondir(part(prelevements[x]!.chimie), 2), serie: 'Substances chimiques' }]),
      source: CONTROLE,
      periode: { debut, fin },
      limite: "Dépasser une limite ne veut pas dire que l'eau est dangereuse : les limites chimiques gardent une marge, et la mairie prévient s'il ne faut pas boire. On compte des prélèvements, pas des habitants. La liste des substances recherchées change au fil des ans, surtout pour les restes de pesticides : une hausse peut venir de là.",
    },
    {
      ...commun,
      id: 'eau-robinet-departements',
      titre: "Où l'eau du robinet dépasse-t-elle le plus souvent une limite chimique ?",
      retenir: `En ${fin}, la part de prélèvements au-dessus d'une limite chimique va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: "Prélèvements au-dessus d'une limite chimique", axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(robinet, COUPURE),
      source: CONTROLE,
      periode: { debut: fin, fin },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles. Dépasser une limite ne veut pas dire que l'eau est dangereuse. Un réseau en difficulté est contrôlé plus souvent, ce qui gonfle la part. Pour votre commune, la mairie affiche les derniers résultats.`,
    },
    {
      ...commun,
      id: 'eau-usages',
      titre: "À quoi sert l'eau que l'on prélève ?",
      retenir: `En ${DERNIERE_FIABLE}, on a prélevé ${nombre(total, 'milliards', 1)} de m³ d'eau douce dans les rivières et les nappes : ${liste(servi)}.`,
      graphique: { type: 'barres', unite: 'Md m³', mesure: "Volume d'eau douce prélevé", axeX: 'Usage', decimales: 1 },
      points: classes.map((c) => ({ x: USAGES[c.usage]![0], y: arrondir(c.y, 2) })),
      source: jeuEcolab(EAU_PRELEVEE, "prélèvements d'eau par usage"),
      periode: { debut: DERNIERE_FIABLE, fin: DERNIERE_FIABLE },
      limite: `Hexagone et outre-mer. Prélever n'est pas consommer : les centrales rendent presque toute l'eau à la rivière, un peu plus chaude, alors que l'arrosage des champs n'en rend presque pas. Le producteur estime ses données fiables jusqu'en ${DERNIERE_FIABLE}. Les petits prélèvements, sans redevance, ne sont pas comptés.`,
    },
    {
      ...commun,
      id: 'eau-baignade',
      titre: "Où l'eau de baignade est-elle la meilleure ?",
      retenir: `En ${saison}, dans les ${plages.length} départements qui comptent au moins ${SITES_MIN} sites, la part d'eaux classées « excellentes » va de ${nombre(moins.y, '%', 1)} (${moins.x}) à ${nombre(propre.y, '%', 1)} (${propre.x}). Dans tout le pays, ${nombre(compter(tous, 'Insuffisante'))} sites sur ${nombre(compter(tous))} ont une eau insuffisante.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Sites à la qualité « excellente »', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(plages, COUPURE),
      source: jeuEcolab(BAIGNADE, 'qualité des eaux de baignade'),
      periode: { debut: saison, fin: saison },
      limite: `Mer, lacs et rivières. Les ${COUPURE} meilleures parts et les ${COUPURE} plus faibles, là où il y a au moins ${SITES_MIN} sites classés. La note vient de deux bactéries mesurées sur quatre saisons : « bonne » et « suffisante » permettent aussi de se baigner. Elle ne dit rien des algues, des déchets ni des courants.`,
    },
    {
      ...commun,
      id: 'eau-sauvetages',
      titre: "Combien d'opérations de secours en mer ?",
      retenir: `En ${apres.x}, les centres de surveillance ont coordonné ${nombre(apres.y)} opérations, environ ${nombre(apres.y / 365)} par jour. C'est ${direEcart(avant.y, apres.y, avant.x)} (${nombre(avant.y)}).`,
      graphique: { type: 'courbe', unite: '', mesure: 'Opérations par an', axeX: 'Année', decimales: 0 },
      points: operations,
      source: CROSS,
      periode: { debut: avant.x, fin: apres.x },
      limite: "Outre-mer compris. Une opération n'est pas toujours un sauvetage : fausses alertes et simples assistances comptent aussi. Les centres ont changé de logiciel en 2021 : comparer avant et après avec prudence.",
    },
    {
      ...commun,
      id: 'eau-secourus',
      titre: 'Quels bateaux et engins sont en difficulté en mer ?',
      retenir: `En ${apres.x}, les plus souvent concernés sont « ${engins[0]!.x.toLowerCase()} » (${nombre(engins[0]!.y)}) et « ${engins[1]!.x.toLowerCase()} » (${nombre(engins[1]!.y)}). Viennent ensuite « ${engins[2]!.x.toLowerCase()} » (${nombre(engins[2]!.y)}) et « ${engins[3]!.x.toLowerCase()} » (${nombre(engins[3]!.y)}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Bateaux et engins concernés par une opération', axeX: 'Embarcation', decimales: 0 },
      points: engins,
      source: CROSS,
      periode: { debut: apres.x, fin: apres.x },
      limite: "Outre-mer compris. Bateau à moteur et voilier : plaisance seulement. L'annexe est le petit canot qui relie un bateau à la côte. Les opérations sans embarcation, comme un nageur en difficulté, ne figurent pas ici, ni les engins mal identifiés.",
    },
  ]
}

export const eau: Collecteur = {
  nom: 'eau',
  async collecter() {
    // Trois serveurs différents : les gros fichiers se chargent en même temps.
    const [prelevements, secours, usages, baignade] = await Promise.all([
      telechargerPrelevements(),
      telechargerSecours(),
      ecolab(EAU_PRELEVEE, 'departement', ['type_eau', 'usage_eau', 'valeur'], "usages de l'eau"),
      ecolab(BAIGNADE, 'departement', ['niveau_qualite_eau_baignade', 'valeur'], 'baignade'),
    ])
    return { questions: construireEau(prelevements, usages, baignade, secours) }
  },
}
