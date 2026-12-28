import { nombre } from '../../src/format.ts'
import type { Point, Question } from '../../src/modele.ts'
import { ouvrirZip } from '../archives.ts'
import { lignesCsv } from '../datagouv.ts'
import { COLONNES_EQUIPEMENTS, compterEquipements, regrouperSorties, type Equipements, type Territoire } from '../equipements.ts'
import { eurostat, melodi, type Observation } from '../lecteurs.ts'
import { telechargerMonuments } from '../monuments.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { direProvisoire, choisir, derniereAnnee, exigerDepartements, jeuEurostat, jeuInsee, nomDepartement, nommerGeo, palmares, parPeriode } from '../organismes.ts'
import { arrondir, direEcart, extremes, maximum, minimum, MOIS } from '../phrases.ts'

const COUPURE = 5
const AFFICHES = 10
/** Les territoires d'outre-mer : l'Insee n'y recense aucun camping. */
const OUTRE_MER = ['971', '972', '973', '974', '976']
/** L'année 2012 manque pour les habitants : la courbe commence juste après. */
const DEBUT = '2013'
/** Avant les fermetures de 2020 et 2021. */
const REPERE = '2019'
const [HABITANTS, ETRANGERS] = ['Habitants de la France', "Venus de l'étranger"]
const LOGEMENTS: [code: string, nom: string][] = [
  ['FRIENDS_FAMILY', 'Famille ou amis'], ['RENTAL', 'Location, gîte, chambre d’hôtes'], ['HOTEL', 'Hôtel'], ['SECOND_HOME', 'Résidence secondaire'], ['CAMPING', 'Camping'],
  ['OTH_RENTED_ACCOM', 'Autre logement payant'], ['OTH_NON_RENTED_ACCOM', 'Autre logement gratuit'],
]
const MENAGES: [serie: string, dims: Record<string, string>][] = [
  ['Ménages pauvres, France', { geo: 'FR', rskpovth: 'B_60' }], ['Tous les ménages, France', { geo: 'FR', rskpovth: 'TOTAL' }], ['Union européenne', { geo: 'EU27_2020', rskpovth: 'TOTAL' }],
]
/** Types de la base des équipements : du sport, de la culture, des lieux où l'on va seul ou en famille. */
const AUTOUR: [type: string, nom: string][] = [
  ['F113', 'Grand terrain (football…)'], ['F102', 'Terrain de boules'], ['F307', 'Bibliothèque'], ['F103', 'Court de tennis'], ['F121', 'Gymnase'], ['F130', 'Skatepark'], ['F101', 'Piscine'], ['F303', 'Cinéma'],
]

export interface SourcesTourisme {
  /** Nuits passées en France, par des habitants (DOM) et des visiteurs étrangers (FOR). */
  nuits: Observation[]
  /** Nuits des visiteurs étrangers dans chaque pays. */
  nuitsEurope: Observation[]
  hebergements: Observation[]
  destinations: Observation[]
  /** Nuits d'hôtel, mois par mois. */
  saison: Observation[]
  campings: Observation[]
  vacances: Observation[]
  equipements: Equipements
  /** Nombre de communes en France. */
  communes: number
}

/** La dernière année dont les douze mois sont connus. */
function douzeMois(saison: Observation[]): { annee: string; points: { x: string; y: number }[]; provisoire: boolean } {
  const connus = new Map(saison.flatMap((o) => (o.dims.GEO === 'FRANCE-F' && o.y !== null ? [[o.dims.TIME_PERIOD!, o.y] as const] : [])))
  const annees = [...new Set([...connus.keys()].map((m) => m.slice(0, 4)))].sort().reverse()
  for (const annee of annees) {
    const valeurs = MOIS.map((x, i) => ({ x, y: connus.get(`${annee}-${String(i + 1).padStart(2, '0')}`) }))
    if (valeurs.every((v): v is { x: string; y: number } => v.y !== undefined)) {
      const provisoire = saison.some((o) => o.dims.GEO === 'FRANCE-F' && o.dims.TIME_PERIOD!.startsWith(annee) && o.dims.OBS_STATUS_FR === 'PROV')
      return { annee, points: valeurs, provisoire }
    }
  }
  throw new Error('hôtels : aucune année complète')
}

export function construireTourisme({ nuits, nuitsEurope, hebergements, destinations, saison, campings, vacances, equipements, communes }: SourcesTourisme): Question[] {
  const commun = { theme: 'tourisme' as const }
  const NUITS = jeuEurostat('tour_occ_ninat', 'nuits passées dans les hébergements touristiques')
  const enMillions = (n: number) => nombre(n / 1e6, 'millions', 1)

  const [habitants, etrangers] = ['DOM', 'FOR'].map((c_resid) => parPeriode(choisir(nuits, { c_resid, geo: 'FR' }), `nuits (${c_resid})`).filter((p) => p.x >= DEBUT))
  const [debut, fin] = [habitants![0]!.x, etrangers!.at(-1)!.x]
  const annees = Array.from({ length: Number(fin) - Number(debut) + 1 }, (_, i) => String(Number(debut) + i))
  const courbe = (serie: string, points: { x: string; y: number }[]): Point[] => annees.map((x) => {
    const y = points.find((p) => p.x === x)?.y
    return { x, y: y === undefined ? null : arrondir(y / 1e6, 1), serie }
  })
  const en = (points: { x: string; y: number }[], x: string, quoi: string) => {
    const p = points.find((v) => v.x === x)
    if (!p) throw new Error(`${quoi} : ${x} absent`)
    return p.y
  }
  const e = palmares(nuitsEurope, 'nuits en Europe')

  const annee = derniereAnnee(hebergements, 'logement')
  const parLogement = (code: string) => {
    const y = choisir(hebergements, { TIME_PERIOD: annee, TYPE_TOUR_ACCOMODATION: code })[0]?.y
    if (!y) throw new Error(`logement : ${code} absent en ${annee}`)
    return y
  }
  const total = parLogement('_T')
  const logements = LOGEMENTS.map(([code, x]) => ({ x, y: (100 * parLogement(code)) / total })).sort((a, b) => b.y - a.y)
  const couverts = logements.reduce((s, l) => s + l.y, 0)
  if (Math.abs(couverts - 100) > 1) throw new Error(`logement : les parts font ${couverts} %`)

  const connus = destinations.filter((o): o is Observation & { y: number } => o.y !== null)
  const anneeVoyages = maximum(parPeriode(choisir(connus, { c_dest: 'DOM' }), 'voyages').map((p) => ({ ...p, y: Number(p.x) }))).x
  const voyages = connus.filter((o) => o.dims.time === anneeVoyages)
  const vers = (code: string) => {
    const y = choisir(voyages, { c_dest: code })[0]?.y
    if (!y) throw new Error(`voyages : ${code} absent en ${anneeVoyages}`)
    return y
  }
  const [enFrance, ailleurs] = [vers('DOM'), vers('FOR')]
  const pays = [
    // Peu de personnes interrogées y sont allées : Eurostat prévient que le chiffre est fragile.
    ...voyages.filter((o) => o.dims.c_dest!.length === 2 && o.dims.c_dest !== 'FR' && !o.dims.OBS_FLAG?.includes('u')).map((o) => ({ x: nommerGeo(o.dims.c_dest!), y: o.y })),
    { x: "Tous les pays d'Afrique", y: vers('AFR') },
  ].sort((a, b) => b.y - a.y).slice(0, AFFICHES)
  const premierPays = pays.find((p) => !p.x.startsWith('Tous'))!

  const mois = douzeMois(saison)
  const [plein, creux] = [maximum(mois.points), minimum(mois.points)]

  const anneeCampings = derniereAnnee(campings, 'campings')
  const places = choisir(campings, { TIME_PERIOD: anneeCampings }).flatMap((o) => {
    const code = /^DEP-(.+)$/.exec(o.dims.GEO!)?.[1]
    const x = code && !OUTRE_MER.includes(code) ? nomDepartement(code) : undefined
    return x && o.y !== null ? [{ x, y: o.y }] : []
  })
  exigerDepartements(places.map((p) => p.x), 'campings', OUTRE_MER)
  const emplacements = places.reduce((s, p) => s + p.y, 0)
  const tete = extremes(places, COUPURE).slice(0, COUPURE)

  const menages = MENAGES.map(([serie, dims]) => parPeriode(choisir(vacances, dims), serie).map((p) => ({ ...p, serie })))
  const [pauvres, tous, union] = menages.map((m) => m.at(-1)!)
  if (pauvres!.x !== tous!.x) throw new Error('vacances : séries de dates différentes')

  const part = (n: number) => arrondir((100 * n) / communes, 1)
  const autour = AUTOUR.map(([type, x]) => ({ x, y: part([...equipements.communes.values()].filter((t) => (t.get(type) ?? 0) > 0).length) })).sort((a, b) => b.y - a.y)
  const aucun = part(communes - equipements.communes.size)
  const autourDe = (nom: string) => nombre(autour.find((a) => a.x === nom)!.y, '%')

  return [
    {
      ...commun,
      id: 'tourisme-nuits',
      titre: "Le tourisme a-t-il retrouvé son niveau d'avant 2020 ?",
      retenir: `En ${fin}, les visiteurs venus de l'étranger ont passé ${enMillions(etrangers!.at(-1)!.y)} de nuits en France, ${direEcart(en(etrangers!, REPERE, 'nuits'), etrangers!.at(-1)!.y, REPERE)}. Les habitants de la France en ont passé ${enMillions(en(habitants!, fin, 'nuits'))}, ${direEcart(en(habitants!, REPERE, 'nuits'), en(habitants!, fin, 'nuits'), REPERE)}.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Millions de nuits passées en France', axeX: 'Année', decimales: 1 },
      points: [...courbe(HABITANTS, habitants!), ...courbe(ETRANGERS, etrangers!)],
      source: NUITS,
      periode: { debut, fin },
      limite: "Hôtels, campings, résidences et autres hébergements collectifs. Les locations entre particuliers et les nuits chez des proches ne sont pas comptées. Chiffres de 2020 et 2021 estimés, car beaucoup d'établissements étaient fermés.",
    },
    {
      ...commun,
      id: 'tourisme-europe',
      titre: 'La France est-elle le pays qui attire le plus ?',
      retenir: `En ${e.annee}, les visiteurs venus de l'étranger ont passé ${enMillions(e.france.y)} de nuits en France. ${e.rang === 1 ? `C'est le plus haut chiffre des ${e.pays} pays comparés.` : `La France est ${e.rang}e sur ${e.pays} pays. En tête : ${e.haut.x}, avec ${enMillions(e.haut.y)}.`}`,
      graphique: { type: 'barres', unite: '', mesure: 'Millions de nuits passées par des visiteurs étrangers', axeX: 'Pays', decimales: 1 },
      points: e.points.filter((p) => p.x !== 'Union européenne').map((p) => ({ x: p.x, y: arrondir(p.y / 1e6, 1) })),
      source: NUITS,
      periode: { debut: e.annee, fin: e.annee },
      limite: "On compte des nuits, pas des visiteurs : une semaine de vacances pèse sept fois plus qu'une étape d'un soir. Hôtels, campings et résidences seulement. Le Royaume-Uni ne figure pas dans ces chiffres. Le graphique montre les pays en tête et en queue du classement, la France et ses grands voisins.",
    },
    {
      ...commun,
      id: 'tourisme-logement',
      titre: 'Où dort-on en vacances ?',
      retenir: `Premier logement des voyages personnels en ${annee} : ${logements[0]!.x.toLowerCase()}, avec ${nombre(logements[0]!.y, '%')} des nuits. L'hôtel représente ${nombre(logements.find((l) => l.x === 'Hôtel')!.y, '%')} des nuits, le camping ${nombre(logements.find((l) => l.x === 'Camping')!.y, '%')}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des nuits, selon le logement', axeX: 'Logement', decimales: 1 },
      points: logements.map((l) => ({ x: l.x, y: arrondir(l.y, 1) })),
      source: jeuInsee('DS_SUIVI_DDE_TOUR', 'suivi de la demande touristique'),
      periode: { debut: annee, fin: annee },
      limite: "Voyages d'au moins une nuit des habitants de l'Hexagone et de la Corse, en France ou à l'étranger. Les voyages professionnels ne sont pas comptés.",
    },
    {
      ...commun,
      id: 'tourisme-destinations',
      titre: 'Où part-on quand on quitte la France ?',
      retenir: `En ${anneeVoyages}, les habitants de la France ont fait ${nombre(ailleurs / 1e6, 'millions')} de voyages à l'étranger, et ${nombre(enFrance / 1e6, 'millions')} en France. Premier pays de destination : ${premierPays.x}, avec ${enMillions(premierPays.y)} de voyages.`,
      graphique: { type: 'barres', unite: '', mesure: 'Millions de voyages dans l’année', axeX: 'Destination', decimales: 1 },
      points: pays.map((p) => ({ x: p.x, y: arrondir(p.y / 1e6, 1) })),
      source: jeuEurostat('tour_dem_ttw', 'voyages selon la destination'),
      periode: { debut: anneeVoyages, fin: anneeVoyages },
      limite: "Voyages d'au moins une nuit, personnels ou professionnels. Eurostat ne détaille pas les pays d'Afrique : le Maroc, la Tunisie et l'Algérie sont comptés ensemble avec les autres.",
    },
    {
      ...commun,
      id: 'tourisme-saison',
      titre: 'Quand les hôtels sont-ils les plus pleins ?',
      retenir: `En ${mois.annee}, le mois le plus chargé est ${plein.x.toLowerCase()} : ${enMillions(1000 * plein.y)} de nuits passées à l'hôtel. Le plus calme est ${creux.x.toLowerCase()}, avec ${enMillions(1000 * creux.y)}.`,
      graphique: { type: 'barres', unite: '', mesure: "Millions de nuits passées à l'hôtel", axeX: 'Mois', decimales: 1 },
      points: mois.points.map((p) => ({ x: p.x, y: arrondir(p.y / 1000, 1) })),
      source: jeuInsee('DS_TOUR_FREQ', 'fréquentation des hébergements touristiques'),
      periode: { debut: mois.annee, fin: mois.annee },
      limite: `Touristes et voyageurs professionnels, français et étrangers. Un mois n'a pas toujours le même nombre de jours, ni de week-ends.${direProvisoire(mois.provisoire ? [mois.annee] : [])}`,
    },
    {
      ...commun,
      id: 'tourisme-campings',
      titre: 'Où y a-t-il le plus de campings ?',
      retenir: `Les campings de l'Hexagone et de la Corse offrent ${nombre(emplacements)} emplacements en ${anneeCampings}. ${nombre((100 * tete.reduce((s, p) => s + p.y, 0)) / emplacements, '%')} se trouvent dans cinq départements : ${tete.map((p) => p.x).join(', ')}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Emplacements de camping', axeX: 'Département', coupure: COUPURE, decimales: 0 },
      points: extremes(places, COUPURE),
      source: jeuInsee('DS_TOUR_CAP', "capacité d'hébergement touristique"),
      periode: { debut: anneeCampings, fin: anneeCampings },
      limite: `Les ${COUPURE} départements qui en ont le plus et les ${COUPURE} qui en ont le moins, emplacements loués à l'année compris. L'outre-mer n'est pas montré : l'Insee n'y compte aucun emplacement.`,
    },
    {
      ...commun,
      id: 'tourisme-vacances',
      titre: 'Qui ne peut pas partir en vacances ?',
      retenir: `En ${tous!.x}, ${nombre(tous!.y, '%')} des habitants de la France n'ont pas les moyens de partir une semaine par an. Parmi les plus pauvres, la part est de ${nombre(pauvres!.y, '%')}. Dans l'ensemble de l'Union européenne, elle est de ${nombre(union!.y, '%')}${union!.x === tous!.x ? '' : ` (${union!.x})`}.`,
      graphique: { type: 'courbe', unite: '%', mesure: "Part des habitants qui n'ont pas les moyens d'une semaine de vacances", axeX: 'Année', decimales: 1 },
      points: menages.flat(),
      source: jeuEurostat('ilc_mdes02', "impossibilité de s'offrir une semaine de vacances"),
      periode: { debut: menages[1]![0]!.x, fin: tous!.x },
      limite: "Ne pas partir par choix, ou pour des raisons de santé, n'est pas compté. « Pauvres » : moins de 60 % du niveau de vie médian. En France, l'enquête a changé en 2020 et en 2022 : les années voisines se comparent mal.",
    },
    {
      ...commun,
      id: 'tourisme-autour',
      titre: 'Que peut-on faire près de chez soi ?',
      retenir: `En ${equipements.annee}, ${autourDe('Bibliothèque')} des communes ont une bibliothèque, ${autourDe('Piscine')} une piscine et ${autourDe('Cinéma')} un cinéma. ${nombre(aucun, '%')} n'ont aucun des équipements de sport, de loisirs ou de culture recensés par l'Insee.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des communes qui en ont au moins un', axeX: 'Équipement', decimales: 1 },
      points: autour,
      source: jeuInsee('DS_BPE_SPORT_CULTURE', 'base permanente des équipements'),
      periode: { debut: equipements.annee, fin: equipements.annee },
      limite: "Une petite commune sans équipement peut être tout près d'une ville qui en a : la part de communes ne dit pas la part d'habitants. La France compte beaucoup de très petites communes.",
    },
  ]
}

const EQUIPEMENTS = 'https://api.insee.fr/melodi/file/DS_BPE_SPORT_CULTURE/'
interface Catalogue {
  product?: { accessURL?: string }[]
}
/** Un fichier par an, dans une archive de 7 Mo qui en fait 143 une fois ouverte. */
async function telechargerEquipements(): Promise<Equipements> {
  const { product = [] } = (await (await telecharger('https://api.insee.fr/melodi/catalog/DS_BPE_SPORT_CULTURE')).json()) as Catalogue
  const url = product.map((p) => p.accessURL ?? '').filter((u) => u.startsWith(EQUIPEMENTS) && /_\d{4}_CSV_FR$/.test(u)).sort().at(-1)
  if (!url) throw new Error('équipements : fichier introuvable')
  const zip = Buffer.from(await (await telecharger(url, { delai: 120_000 })).arrayBuffer())
  return compterEquipements(lignesCsv(ouvrirZip(zip, /_data\.csv$/), { colonnes: COLONNES_EQUIPEMENTS, quoi: 'équipements', separateur: ';' }))
}

async function telechargerTerritoire(): Promise<Territoire> {
  const lire = async (chemin: string) => (await (await telecharger(`https://geo.api.gouv.fr/${chemin}&format=json`, { delai: 60_000 })).json())
  const [communes, anciennes] = await Promise.all([lire('communes?fields=code,nom,codeDepartement'), lire('communes_associees_deleguees?fields=code,chefLieu')]) as [Territoire['communes'], Territoire['anciennes']]
  // Hors des départements, l'Insee ne recense pas les équipements.
  return { communes: communes.filter((c) => nomDepartement(c.codeDepartement)), anciennes }
}

export const tourisme: Collecteur = {
  nom: 'tourisme',
  async collecter() {
    const cetteAnnee = new Date().getFullYear()
    const mois = [cetteAnnee - 2, cetteAnnee - 1].flatMap((a) => MOIS.map((_, i) => `${a}-${String(i + 1).padStart(2, '0')}`))
    const recentes = { sinceTimePeriod: String(cetteAnnee - 3) }
    const nuitsDe = { unit: 'NR', nace_r2: 'I551-I553' }
    const [nuits, nuitsEurope, destinations, vacances, territoire, monuments, equipements] = await Promise.all([
      eurostat('statistics', 'tour_occ_ninat', { ...nuitsDe, geo: 'FR', c_resid: ['DOM', 'FOR'], sinceTimePeriod: DEBUT }),
      eurostat('statistics', 'tour_occ_ninat', { ...nuitsDe, c_resid: 'FOR', ...recentes }),
      eurostat('statistics', 'tour_dem_ttw', { geo: 'FR', purpose: 'TOTAL', duration: 'N_GE1', unit: 'NR', ...recentes }),
      eurostat('statistics', 'ilc_mdes02', { hhcomp: 'TOTAL', geo: ['FR', 'EU27_2020'], sinceTimePeriod: '2003' }),
      telechargerTerritoire(),
      telechargerMonuments(),
      telechargerEquipements(),
    ])
    // L'Insee limite le rythme des requêtes : l'une après l'autre.
    const hebergements = await melodi('DS_SUIVI_DDE_TOUR', { TOUR_MEASURE: 'NIGHT_SPENT', TRAVEL_REASON: 'VST_PERSO', FREQ: 'A', MODE_TRANSPORT: '_T', TRAVEL_DEST: '_T', TIME_PERIOD: [String(cetteAnnee - 2), String(cetteAnnee - 1)] })
    const saison = await melodi('DS_TOUR_FREQ', { TOUR_MEASURE: 'NIGHT_SPENT', ACTIVITY: 'I551', FREQ: 'M', HOTEL_STA: '_T', UNIT_LOC_RANKING: '_T', TOUR_RESID: '_T', GEO: 'FRANCE-F', TIME_PERIOD: mois })
    const campings = await melodi('DS_TOUR_CAP', { TOUR_MEASURE: 'PLACE', ACTIVITY: 'I553', UNIT_LOC_RANKING: '_T', L_STAY: '_T', GEO: 'DEP' })
    const documents = regrouperSorties(equipements, monuments.communes, territoire)
    exigerDepartements(Object.values(documents).map((d) => d.departement), 'sorties par commune')
    return { questions: construireTourisme({ nuits, nuitsEurope, hebergements, destinations, saison, campings, vacances, equipements, communes: territoire.communes.length }), documents }
  },
}
