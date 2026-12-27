import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { ecolab, jeuEcolab, REVUE } from '../datagouv.ts'
import { GBIF, telechargerObservations, type Observations } from '../gbif.ts'
import { eurostat, texte, valeur, type Ligne, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, exigerDepartements, jeuEurostat, nomDepartement } from '../organismes.ts'
import { arrondir, direEcart, evolution, extremes, liste, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const TERRES = '67cad6e56dd353d1b242b1b1'
const FORETS = '6a471c4a3d4585850f77abdb'
/** Un terrain de football aux dimensions internationales, en hectares. */
const TERRAIN = 0.714

const SOLS: Record<string, string> = {
  C00: 'Bois et forêts', B00: 'Cultures', E00: 'Prairies', A00: 'Sols artificiels', F00: 'Sols nus', D00: 'Landes et friches', G00: 'Lacs et rivières', H00: 'Zones humides',
}

/** L'inventaire forestier réunit Paris et ces départements voisins sous une seule ligne, et ne couvre pas l'outre-mer. */
const SANS_FORET = ['75', '78', '91', '92', '93', '94', '95', '971', '972', '973', '974', '976']

const GROUPES = [['CO_ALL', 'Toutes les espèces communes'], ['CO_FARM', 'Espèces des champs'], ['CO_FOR', 'Espèces des forêts']] as const

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']

/** Clés du GBIF. Quelques espèces de plus que les dix premières : le classement peut bouger. */
const OISEAUX: Record<string, string> = {
  2490719: 'Merle noir', 9705453: 'Mésange charbonnière', 2494422: 'Pinson des arbres', 2492462: 'Rougegorge familier', 2487879: 'Mésange bleue',
  2495455: 'Pigeon ramier', 5231190: 'Moineau domestique', 5229490: 'Pie bavarde', 9409796: 'Corneille noire', 2495696: 'Tourterelle turque',
  2492956: 'Fauvette à tête noire', 9809229: 'Étourneau sansonnet', 2494686: 'Chardonneret élégant', 2493091: 'Pouillot véloce', 2480537: 'Buse variable',
  5845582: "Verdier d'Europe", 5231438: 'Troglodyte mignon', 5229493: 'Geai des chênes', 9761484: 'Canard colvert', 9797180: 'Héron cendré',
}

const deMois = (m: string) => (/^[ao]/i.test(m) ? `d'${m.toLowerCase()}` : `de ${m.toLowerCase()}`)

/** Part de l'espèce parmi tous les oiseaux notés le même mois, et saison où elle est bien présente. */
function saison(espece: Map<string, number>, tous: Map<string, number>, serie: string) {
  const points = MOIS.map((x, i) => {
    const total = tous.get(String(i + 1))
    if (!total) throw new Error(`oiseaux : aucune observation au mois ${i + 1}`)
    return { x, y: arrondir((1000 * (espece.get(String(i + 1)) ?? 0)) / total, 1), serie }
  })
  const presente = points.filter((p) => p.y >= maximum(points).y / 4)
  return { points, debut: presente[0]!, fin: presente.at(-1)! }
}

export function construireNature(sols: Observation[], terres: Ligne[], forets: Ligne[], oiseaux: Observation[], { periode: [debut, fin], total, mois, hirondelle, coucou, especes }: Observations): Question[] {
  const commun = { theme: 'nature' as const }
  const derniere = (o: Observation[]) => o.map((l) => l.dims.time!).reduce((a, b) => (b > a ? b : a))

  const anneeSols = derniere(sols)
  const types = Object.entries(SOLS).map(([landcover, x]) => {
    const y = choisir(sols, { landcover, time: anneeSols })[0]?.y
    if (y === undefined || y === null) throw new Error(`sols ${anneeSols} : ${x} absent`)
    return { x, y }
  }).sort((a, b) => b.y - a.y)
  const couvert = types.reduce((s, t) => s + t.y, 0)
  if (Math.abs(couvert - 100) > 0.5) throw new Error(`sols ${anneeSols} : le total fait ${couvert} %`)
  const cites = types.slice(0, 3).map((t) => `${nombre(t.y, '%')} de ${t.x.toLowerCase()}`)

  const annees = [...new Set(terres.map((l) => texte(l, 'annee')))].sort()
  const surface = (annee: string, secteur?: string) => {
    const lignes = terres.filter((l) => l.annee === annee && (!secteur || l.secteur_enaf === secteur))
    if (!lignes.length) throw new Error(`terres construites ${annee} : ${secteur} absent`)
    return arrondir(lignes.reduce((s, l) => s + (valeur(l, 'valeur') ?? 0), 0))
  }
  for (const a of annees) exigerDepartements(terres.filter((l) => l.annee === a).map((l) => nomDepartement(texte(l, 'code')) ?? ''), `terres construites ${a}`, ['976'])
  const [t0, t1] = [annees[0]!, annees.at(-1)!]
  const parJour = surface(t1) / 365

  const anneeForets = forets.map((l) => texte(l, 'annee')).reduce((a, b) => (b > a ? b : a))
  const boisees = forets.filter((l) => l.annee === anneeForets && !SANS_FORET.includes(texte(l, 'code'))).flatMap((l) => {
    const [x, y] = [nomDepartement(texte(l, 'code')), valeur(l, 'valeur')]
    return x && y !== null ? [{ x, y }] : []
  })
  exigerDepartements(boisees.map((f) => f.x), 'forêts', SANS_FORET)
  const [plus, moins] = [maximum(boisees), minimum(boisees)]

  const anneeOiseaux = derniere(oiseaux)
  const groupes = GROUPES.map(([comspec, serie]) => {
    const points = choisir(oiseaux, { comspec }).map((o) => ({ x: o.dims.time!, y: o.y, serie })).sort((a, b) => a.x.localeCompare(b.x))
    const dernier = points.at(-1)
    if (!dernier || dernier.x !== anneeOiseaux || dernier.y === null) throw new Error(`oiseaux d'Europe ${anneeOiseaux} : ${serie} absent`)
    return { serie, points, y: dernier.y }
  })
  const direIndice = (y: number) => ({ stable: "n'ont presque pas changé", hausse: `ont augmenté de ${nombre(y - 100, '%')}`, baisse: `ont baissé de ${nombre(100 - y, '%')}` })[evolution(100, y)]
  const [ensemble, ...milieux] = groupes as [(typeof groupes)[0], ...typeof groupes]
  const pire = minimum(milieux)

  const [rustique, gris] = [saison(hirondelle, mois, 'Hirondelle rustique'), saison(coucou, mois, 'Coucou gris')]
  const dix = [...especes].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([cle, y]) => {
    const x = OISEAUX[cle]
    if (!x) throw new Error(`oiseaux : espèce ${cle} sans nom français`)
    return { x, y }
  })

  return [
    {
      ...commun,
      id: 'nature-sols',
      titre: 'Comment nos sols sont-ils occupés ?',
      retenir: `En ${anneeSols}, le territoire se partage surtout entre ${liste(cites)}. Les sols artificiels, comme les bâtiments, les routes et les parkings, en couvrent ${nombre(types.find((t) => t.x === SOLS.A00)!.y, '%', 1)}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part du territoire', axeX: 'Occupation', decimales: 1 },
      points: types,
      source: jeuEurostat('lan_lcv_ovw', 'enquête sur la couverture des sols'),
      periode: { debut: anneeSols, fin: anneeSols },
      limite: "France métropolitaine. Des enquêteurs relèvent ce qui couvre le sol sur des milliers de points, et le reste est estimé. Un jardin ou une pelouse compte dans les prairies, pas dans les sols artificiels.",
    },
    {
      ...commun,
      id: 'nature-terres',
      titre: 'Combien de terres construit-on chaque année ?',
      retenir: `En ${t1}, ${nombre(surface(t1), 'hectares')} de champs, de forêts ou d'espaces naturels ont été urbanisés, soit environ ${nombre(parJour / TERRAIN)} terrains de football par jour. C'est ${direEcart(surface(t0), surface(t1), t0)}.`,
      graphique: { type: 'courbe', unite: 'hectares', mesure: 'Terres urbanisées par an', axeX: 'Année', decimales: 0 },
      points: annees.flatMap((x) => [{ x, y: surface(x, 'Habitat'), serie: 'Habitat' }, { x, y: surface(x, 'Activité'), serie: 'Activité économique' }]),
      source: jeuEcolab(TERRES, "consommation d'espaces naturels, agricoles et forestiers"),
      periode: { debut: t0, fin: t1 },
      limite: "Le total de la phrase ajoute les routes, les voies ferrées et les usages mixtes ou inconnus aux deux courbes. Surfaces tirées des fichiers des impôts fonciers : elles comprennent les jardins des maisons neuves. Mayotte n'est pas couverte.",
    },
    {
      ...commun,
      id: 'nature-foret',
      titre: 'Où la forêt couvre-t-elle le plus de terrain ?',
      retenir: `En ${anneeForets}, la part du territoire couverte par la forêt va de ${nombre(moins.y, '%')} (${moins.x}) à ${nombre(plus.y, '%')} (${plus.x}), parmi ${boisees.length} départements.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part du département couverte par la forêt', axeX: 'Département', coupure: COUPURE, decimales: 0 },
      points: extremes(boisees, COUPURE),
      source: jeuEcolab(FORETS, "taux de boisement, d'après l'inventaire forestier de l'IGN"),
      periode: { debut: anneeForets, fin: anneeForets },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles. Sans Paris, les Hauts-de-Seine, la Seine-Saint-Denis, le Val-de-Marne, les Yvelines, l'Essonne et le Val-d'Oise, qui n'ont pas de chiffre séparé, ni l'outre-mer, absent de cette source. Une grande forêt n'est pas toujours une forêt riche en espèces.${REVUE}`,
    },
    {
      ...commun,
      id: 'nature-oiseaux',
      titre: "Y a-t-il moins d'oiseaux qu'avant ?",
      retenir: `Dans l'Union européenne, les populations d'oiseaux communs ${direIndice(ensemble.y)} entre 1990 et ${anneeOiseaux}. Le groupe le plus bas est « ${pire.serie.toLowerCase()} » : ${nombre(pire.y)} pour 100 en 1990.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Populations, base 100 en 1990', axeX: 'Année', decimales: 1 },
      points: groupes.flatMap((g) => g.points),
      source: jeuEurostat('env_bio3', "indice des oiseaux communs"),
      periode: { debut: '1990', fin: anneeOiseaux },
      limite: "Ensemble de l'Union européenne : Eurostat ne donne pas la France seule. L'indice est une moyenne entre espèces, où un oiseau rare pèse autant qu'un oiseau fréquent. Les courbes sont lissées, et le déclin de certaines espèces a commencé avant 1990.",
    },
    {
      ...commun,
      id: 'nature-hirondelles',
      titre: 'Quand reviennent les hirondelles ?',
      retenir: `L'hirondelle rustique est bien présente ${deMois(rustique.debut.x)} à ${rustique.fin.x.toLowerCase()}. En ${rustique.debut.x.toLowerCase()}, elle représente déjà ${nombre(rustique.debut.y)} oiseaux notés sur 1 000. Le coucou gris, lui, se remarque ${deMois(gris.debut.x)} à ${gris.fin.x.toLowerCase()}.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Pour 1 000 oiseaux notés le même mois', axeX: 'Mois', decimales: 1 },
      points: [...rustique.points, ...gris.points],
      source: GBIF,
      periode: { debut, fin },
      limite: "Observations faites par des passionnés et des naturalistes, toutes années réunies. Elles sont rapportées à tous les oiseaux notés le même mois, car on observe plus au printemps. Le coucou s'entend plus qu'il ne se voit : quand il se tait, on ne le note plus, même s'il est encore là.",
    },
    {
      ...commun,
      id: 'nature-especes',
      titre: 'Quels oiseaux voit-on le plus ?',
      retenir: `De ${debut} à ${fin}, sur ${nombre(total / 1e6, 'millions', 1)} d'observations d'oiseaux, l'espèce la plus notée est « ${dix[0]!.x.toLowerCase()} » (${nombre(dix[0]!.y)} fois). Suivent « ${dix[1]!.x.toLowerCase()} » et « ${dix[2]!.x.toLowerCase()} ».`,
      graphique: { type: 'barres', unite: '', mesure: "Nombre d'observations", axeX: 'Espèce', decimales: 0 },
      points: dix,
      source: GBIF,
      periode: { debut, fin },
      limite: "Ce que les gens notent, pas ce qui existe : un oiseau de jardin est plus souvent vu qu'un oiseau discret, et un oiseau très banal n'est pas toujours noté. Observations faites par des personnes, sans les balises GPS, et publiées sous licence libre.",
    },
  ]
}

export const nature: Collecteur = {
  nom: 'nature',
  async collecter() {
    const fin = new Date().getFullYear() - 1
    const [sols, oiseaux, terres, forets, observations] = await Promise.all([
      eurostat('statistics', 'lan_lcv_ovw', { geo: 'FR', unit: 'PC', landcover: Object.keys(SOLS) }),
      eurostat('statistics', 'env_bio3', { geo: 'EU27_2020', statinfo: 'SME', unit: 'I90' }),
      ecolab(TERRES, 'departement', ['secteur_enaf', 'valeur'], 'terres construites'),
      ecolab(FORETS, 'departement', ['valeur'], 'forêts'),
      telechargerObservations([String(fin - 10), String(fin)]),
    ])
    return { questions: construireNature(sols, terres, forets, oiseaux, observations) }
  },
}
