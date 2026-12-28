import { nombre } from '../../src/format.ts'
import type { Point, Question } from '../../src/modele.ts'
import { nomPays } from '../../src/noms-pays.ts'
import { lireFeuilles, type Tableau } from '../classeurs.ts'
import { choisirParAnnee, jeuDatagouv } from '../datagouv.ts'
import { eurostat, melodi, type Observation } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { choisir, derniereAnnee, direProvisoire, exigerDepartements, jeuEurostat, jeuInsee, nomDepartement, palmares, parPeriode } from '../organismes.ts'
import { arrondir, extremes, liste, maximum, minimum } from '../phrases.ts'

const REGISTRE = '5c5d559c8b4c4178380e6da7'
const FEUILLE = 'communaute_francaise_2017_v2'
const AFFICHES = 10
const COUPURE = 5
const UNION = 'EU27_2020'
/** Le recensement ne détaille pas ce département. */
const SANS_RECENSEMENT = ['976']
/** Part de la richesse nationale que les pays riches ont promis à l'ONU de consacrer à l'aide. */
const OBJECTIF_ONU = 0.7

/** Pays détaillés par le recensement, puis groupes de pays : un groupe n'est pas le premier pays d'origine. */
const ORIGINES: [code: string, nom: string][] = [['12', 'Algérie'], ['504', 'Maroc'], ['620', 'Portugal'], ['788', 'Tunisie'], ['380', 'Italie'], ['792', 'Turquie'], ['724', 'Espagne']]
const GROUPES: [code: string, nom: string][] = [['AFR_OTH', "Reste de l'Afrique"], ['UE27_OTH', "Reste de l'Union européenne"], ['EUR_OTH', "Reste de l'Europe"], ['ROW', 'Reste du monde']]
const MOTIFS: [code: string, serie: string][] = [['EDUC', 'Études'], ['FAM', 'Famille'], ['EMP', 'Travail'], ['OTH', 'Autres motifs']]

export interface Registre {
  annee: string
  total: number
  pays: { x: string; y: number }[]
}
export interface SourcesMonde {
  /** Immigrés par pays de naissance, en France et dans chaque département. */
  immigres: Observation[]
  /** Habitants de chaque département, l'année du recensement. */
  habitants: Observation[]
  arrivees: Observation[]
  departs: Observation[]
  titres: Observation[]
  asile: Observation[]
  population: Observation[]
  nationalite: Observation[]
  registre: Registre
  aide: Observation[]
  poids: { superficie: Observation[]; richesse: Observation[]; electricite: Observation[]; nuits: Observation[] }
}

/** Le registre des Français de l'étranger : une ligne par pays, une colonne par année. */
export function lireRegistre([entete = [], ...lignes]: Tableau): Registre {
  const annees = entete.flatMap((c, colonne) => {
    const annee = /^inscrits_(\d{4})$/i.exec(String(c))?.[1]
    return annee ? [{ annee, colonne }] : []
  }).sort((a, b) => a.annee.localeCompare(b.annee))
  const derniere = annees.at(-1)
  if (!derniere) throw new Error('registre : colonne des inscrits absente')
  const pays: Registre['pays'] = []
  let total: number | undefined
  for (const l of lignes) {
    const y = l[derniere.colonne]
    if (y === null || y === undefined) continue
    if (typeof y !== 'number') throw new Error(`registre : nombre illisible « ${y} »`)
    if (l[1] === 'Total') total = y
    else pays.push({ x: nomPays(String(l[0])) ?? String(l[1]), y })
  }
  const somme = pays.reduce((s, p) => s + p.y, 0)
  if (total === undefined || total !== somme) throw new Error(`registre : ${somme} inscrits dans les pays, ${total} au total`)
  return { annee: derniere.annee, total, pays: pays.sort((a, b) => b.y - a.y) }
}

type Annuel = { x: string; y: number }[]
/** Deux séries paraissent rarement le même jour : la plus avancée attend l'autre. */
function jusquaLaMemeAnnee(a: Annuel, b: Annuel): [Annuel, Annuel] {
  const fin = a.findLast((p) => b.some((q) => q.x === p.x))?.x
  if (!fin) throw new Error('séries sans année commune')
  return [a.filter((p) => p.x <= fin), b.filter((p) => p.x <= fin)]
}

/** La part de la France dans l'Union, la dernière année où les deux sont connues. */
function partFrance(observations: Observation[], quoi: string): { annee: string; y: number; provisoire: boolean } {
  const [france, union] = ['FR', UNION].map((geo) => new Map(parPeriode(choisir(observations, { geo }), `${quoi} (${geo})`).map((p) => [p.x, p.y])))
  const annee = [...france!.keys()].filter((a) => union!.has(a)).at(-1)
  if (!annee) throw new Error(`${quoi} : aucune année commune`)
  const provisoire = observations.some(({ dims }) => ['FR', UNION].includes(dims.geo!) && dims.time === annee && dims.OBS_FLAG?.includes('p'))
  return { annee, y: (100 * france!.get(annee)!) / union!.get(annee)!, provisoire }
}

export function construireMonde({ immigres, habitants, arrivees, departs, titres, asile, population, nationalite, registre, aide, poids }: SourcesMonde): Question[] {
  const commun = { theme: 'monde' as const }
  const RECENSEMENT = jeuInsee('DS_RP_TD_IMMI_AGESEX_PAYSNAISS_R_PRINC', 'recensement de la population')
  const milliers = (n: number) => nombre(1000 * Math.round(n / 1000))

  const anneeImmigres = derniereAnnee(immigres, 'immigrés')
  const recenses = choisir(immigres, { TIME_PERIOD: anneeImmigres })
  const nesDans = (code: string, nom: string) => {
    const y = choisir(recenses, { GEO: 'FRANCE-F', AREA_COUNTRY: code })[0]?.y
    if (!y) throw new Error(`immigrés : ${nom} absent`)
    return y
  }
  const immigresFrance = nesDans('_T', 'total')
  const parOrigine = (groupe: typeof ORIGINES) => groupe.map(([code, x]) => ({ x, y: (100 * nesDans(code, x)) / immigresFrance }))
  const pays = parOrigine(ORIGINES).sort((a, b) => b.y - a.y)
  const origines = [...pays, ...parOrigine(GROUPES)]
  const couverts = origines.reduce((s, p) => s + p.y, 0)
  if (Math.abs(couverts - 100) > 1) throw new Error(`immigrés : les origines font ${couverts} %`)

  const parDepartement = (observations: Observation[]) => new Map(observations.flatMap((o) => (o.dims.GEO!.startsWith('DEP-') && o.y !== null ? [[o.dims.GEO!.slice(4), o.y] as const] : [])))
  const recensesPar = parDepartement(choisir(recenses, { AREA_COUNTRY: '_T' }))
  // Une part se calcule sur la population de la même année.
  const habitantsPar = parDepartement(choisir(habitants, { TIME_PERIOD: anneeImmigres }))
  const departements = [...recensesPar].flatMap(([code, n]) => {
    const [x, h] = [nomDepartement(code), habitantsPar.get(code)]
    return x && h ? [{ x, y: (100 * n) / h, n, h }] : []
  })
  exigerDepartements(departements.map((d) => d.x), 'immigrés', SANS_RECENSEMENT)
  const moyenne = (100 * immigresFrance) / departements.reduce((s, d) => s + d.h, 0)
  const partsDepartements = departements.map(({ x, y }) => ({ x, y }))

  const [entrees, sorties] = jusquaLaMemeAnnee(parPeriode(arrivees, 'arrivées'), parPeriode(departs, 'départs'))
  const [arrivee, depart] = [entrees.at(-1)!, sorties.at(-1)!]
  const flux = [['Arrivées', entrees], ['Départs', sorties]] as const
  const provisoiresFlux = arrivees.filter((o) => o.dims.OBS_FLAG?.includes('p') && o.dims.time! <= arrivee.x).map((o) => o.dims.time!)

  const parMotif = MOTIFS.map(([reason, serie]) => ({ serie, points: parPeriode(choisir(titres, { reason }), serie) }))
  const totaux = parPeriode(choisir(titres, { reason: 'TOTAL' }), 'titres de séjour')
  const dernierTotal = totaux.at(-1)!
  const motifs = parMotif.map(({ serie, points }) => ({ serie, y: points.find((p) => p.x === dernierTotal.x)?.y ?? NaN }))
  const sommeMotifs = motifs.reduce((s, m) => s + m.y, 0)
  if (!(Math.abs(sommeMotifs - dernierTotal.y) <= 0.01 * dernierTotal.y)) throw new Error(`titres de séjour ${dernierTotal.x} : ${sommeMotifs} selon les motifs, ${dernierTotal.y} au total`)
  const partMotif = (serie: string) => nombre((100 * motifs.find((m) => m.serie === serie)!.y) / dernierTotal.y, '%')
  const provisoiresTitres = titres.filter((o) => o.dims.OBS_FLAG?.includes('p')).map((o) => o.dims.time!)

  const residents = new Map(population.flatMap((o) => (o.y ? [[`${o.dims.geo} ${o.dims.time}`, o.y] as const] : [])))
  const demandes = palmares(asile.flatMap((o) => {
    const h = residents.get(`${o.dims.geo} ${o.dims.time}`)
    return h && o.y !== null ? [{ ...o, y: (100_000 * o.y) / h }] : []
  }), "demandes d'asile")
  if (demandes.union === null) throw new Error("demandes d'asile : Union européenne absente")

  const acquisitions = parPeriode(nationalite, 'nationalité')
  const [premiere, derniere, haute] = [acquisitions[0]!, acquisitions.at(-1)!, maximum(acquisitions)]
  const rappelHaut = haute.x === premiere.x || haute.x === derniere.x ? '' : ` L'année la plus haute est ${haute.x}, avec ${nombre(haute.y)}.`

  const inscrits = registre.pays.slice(0, AFFICHES)

  const parts: { x: string; annee: string; y: number; provisoire: boolean }[] = [
    { x: 'Habitants', ...partFrance(population, 'population') },
    { x: 'Superficie', ...partFrance(poids.superficie, 'superficie') },
    { x: 'Richesse produite', ...partFrance(poids.richesse, 'richesse') },
    { x: 'Production d’électricité', ...partFrance(poids.electricite, 'électricité') },
    { x: 'Nuits de visiteurs étrangers', ...partFrance(poids.nuits, 'nuits') },
  ].sort((a, b) => b.y - a.y)
  const habitantsUnion = parts.find((p) => p.x === 'Habitants')!
  const autres = parts.filter((p) => p !== habitantsUnion)
  const direPart = (p: { x: string; y: number }) => `${nombre(p.y, '%')} (${p.x.toLowerCase()})`
  const annees = parts.map((p) => p.annee).sort()
  const instables = parts.filter((p) => p.provisoire).map((p) => p.x.toLowerCase())

  const aideDe = (geo: string) => parPeriode(choisir(aide, { geo }), `aide (${geo})`)
  const aides = jusquaLaMemeAnnee(aideDe('FR'), aideDe(UNION)).map((points, i) => points.map((p) => ({ ...p, serie: ['France', 'Union européenne'][i]! })))
  const [aideFrance, aideUnion] = aides.map((s) => s.at(-1)!)
  const atteint = aideFrance!.y >= OBJECTIF_ONU
  const pour = (n: number) => nombre(n, '%', 2)

  const lignes = (serie: string, points: { x: string; y: number }[]): Point[] => points.map((p) => ({ x: p.x, y: arrondir(p.y / 1000, 1), serie }))

  return [
    {
      ...commun,
      id: 'monde-origines',
      titre: "D'où viennent les immigrés qui vivent en France ?",
      retenir: `${nombre(immigresFrance / 1e6, 'millions', 1)} d'immigrés vivent en France en ${anneeImmigres}, soit ${nombre(moyenne, '%')} des habitants. Premier pays de naissance : ${pays[0]!.x} (${nombre(pays[0]!.y, '%')}), puis ${pays[1]!.x} (${nombre(pays[1]!.y, '%')}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des immigrés, selon le pays de naissance', axeX: 'Origine', decimales: 1 },
      points: origines.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: RECENSEMENT,
      periode: { debut: anneeImmigres, fin: anneeImmigres },
      limite: "Un immigré est une personne née étrangère à l'étranger. Elle peut être devenue française. Le recensement ne détaille que sept pays ; les autres sont montrés par groupes, en bas. Mayotte n'est pas comprise.",
    },
    {
      ...commun,
      id: 'monde-departements',
      titre: 'Dans quels départements les immigrés vivent-ils ?',
      retenir: `En ${anneeImmigres}, ${nombre(moyenne, '%')} des habitants de la France sont immigrés. Selon le département, la part va de ${nombre(minimum(partsDepartements).y, '%', 1)} (${minimum(partsDepartements).x}) à ${nombre(maximum(partsDepartements).y, '%', 1)} (${maximum(partsDepartements).x}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des immigrés dans la population', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(partsDepartements, COUPURE, 1),
      source: RECENSEMENT,
      autreSource: jeuInsee('DS_ESTIMATION_POPULATION', 'estimations de population'),
      periode: { debut: anneeImmigres, fin: anneeImmigres },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles. Un immigré est une personne née étrangère à l'étranger, devenue française ou non. Le fichier ne couvre pas Mayotte.`,
    },
    {
      ...commun,
      id: 'monde-arrivees',
      titre: "Combien de personnes s'installent en France, et combien en partent ?",
      retenir: `En ${arrivee.x}, environ ${milliers(arrivee.y)} personnes sont venues s'installer en France et ${milliers(depart.y)} en sont parties.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Milliers de personnes dans l’année', axeX: 'Année', decimales: 1 },
      points: flux.flatMap(([serie, points]) => lignes(serie, points)),
      source: jeuEurostat('migr_imm8', 'immigration'),
      autreSource: jeuEurostat('migr_emi2', 'émigration'),
      periode: { debut: entrees[0]!.x, fin: arrivee.x },
      limite: `Toutes les personnes venues ou parties pour un an au moins, quelle que soit leur nationalité : les Français qui reviennent ou s'en vont sont compris. Ce sont des estimations : personne ne déclare son départ.${direProvisoire(provisoiresFlux)}`,
    },
    {
      ...commun,
      id: 'monde-raisons',
      titre: 'Pour quelles raisons obtient-on un premier titre de séjour ?',
      retenir: `En ${dernierTotal.x}, la France a délivré ${nombre(dernierTotal.y)} premiers titres de séjour. Études : ${partMotif('Études')}. Famille : ${partMotif('Famille')}. Travail : ${partMotif('Travail')}. Autres motifs, dont l'asile et la santé : ${partMotif('Autres motifs')}.`,
      graphique: { type: 'aires', unite: '', mesure: 'Milliers de premiers titres de séjour', axeX: 'Année', decimales: 1 },
      points: parMotif.flatMap(({ serie, points }) => lignes(serie, points)),
      source: jeuEurostat('migr_resfirst', 'premiers titres de séjour'),
      periode: { debut: totaux[0]!.x, fin: dernierTotal.x },
      limite: `Titres de trois mois ou plus. « Autres motifs » regroupe surtout l'asile, les soins et les visiteurs. Les citoyens de l'Union européenne n'ont pas besoin de titre : ils ne sont pas comptés.${direProvisoire(provisoiresTitres)}`,
    },
    {
      ...commun,
      id: 'monde-asile',
      titre: "Combien de personnes demandent l'asile, en France et ailleurs ?",
      retenir: `En ${demandes.annee}, la France a reçu ${nombre(demandes.france.y)} premières demandes d'asile pour 100 000 habitants : ${demandes.rang === 1 ? 'le chiffre le plus élevé' : `le ${demandes.rang}e chiffre`} des ${demandes.pays} pays comparés. Dans l'Union européenne, la moyenne est de ${nombre(demandes.union)}.`,
      graphique: { type: 'barres', unite: '', mesure: "Premières demandes d'asile pour 100 000 habitants", axeX: 'Pays', decimales: 0 },
      points: demandes.points.map((p) => ({ x: p.x, y: arrondir(p.y) })),
      source: jeuEurostat('migr_asyappctza', "demandeurs d'asile"),
      autreSource: jeuEurostat('demo_pjan', 'population'),
      periode: { debut: demandes.annee, fin: demandes.annee },
      limite: `Une demande n'est pas un accord : une partie est refusée. Les personnes déjà passées par un autre pays peuvent y avoir aussi demandé l'asile. Le graphique montre les pays en tête et en queue du classement, la France et ses grands voisins.${demandes.provisoire ? direProvisoire([demandes.annee]) : ''}`,
    },
    {
      ...commun,
      id: 'monde-nationalite',
      titre: 'Combien de personnes deviennent françaises chaque année ?',
      retenir: `En ${derniere.x}, ${nombre(derniere.y)} personnes ont acquis la nationalité française. Elles étaient ${nombre(premiere.y)} en ${premiere.x}.${rappelHaut}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Personnes devenues françaises dans l’année', axeX: 'Année', decimales: 0 },
      points: acquisitions,
      source: jeuEurostat('migr_acq', 'acquisitions de la nationalité'),
      periode: { debut: premiere.x, fin: derniere.x },
      limite: "Par décision de l'État, par mariage, ou par déclaration pour les jeunes nés en France de parents étrangers. Les enfants français dès la naissance ne sont pas comptés.",
    },
    {
      ...commun,
      id: 'monde-expatries',
      titre: "Où vivent les Français de l'étranger ?",
      retenir: `${nombre(registre.total)} Français étaient inscrits au registre des Français de l'étranger en ${registre.annee}. Les trois premiers pays : ${liste(inscrits.slice(0, 3).map((p) => p.x))}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Français inscrits auprès du consulat', axeX: 'Pays', decimales: 0 },
      points: inscrits,
      source: jeuDatagouv(REGISTRE, "Ministère de l'Europe et des Affaires étrangères, registre des Français établis hors de France"),
      periode: { debut: registre.annee, fin: registre.annee },
      limite: `S'inscrire n'est pas obligatoire : le nombre réel est plus élevé. Le ministère n'a pas publié de fichier ouvert plus récent. Les ${AFFICHES} premiers pays.`,
    },
    {
      ...commun,
      id: 'monde-poids',
      titre: "Que pèse la France dans l'Union européenne ?",
      retenir: `La France compte ${nombre(habitantsUnion.y, '%')} des habitants de l'Union européenne. Parmi les autres mesures, sa part la plus forte est de ${direPart(maximum(autres))}, la plus faible de ${direPart(minimum(autres))}.`,
      graphique: { type: 'barres', unite: '%', mesure: "Part de la France dans le total de l'Union européenne", axeX: 'Mesure', decimales: 1 },
      points: parts.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: { ...jeuEurostat('demo_pjan', 'population, superficie, PIB, électricité et nuits de tourisme'), url: 'https://ec.europa.eu/eurostat/databrowser/explore/all/all_themes?lang=fr' },
      periode: { debut: annees[0]!, fin: annees.at(-1)! },
      limite: `Union à 27 pays, sans le Royaume-Uni. Dernière année connue pour chaque mesure : ${parts.map((p) => `${p.x.toLowerCase()} ${p.annee}`).join(', ')}. La superficie comprend l'outre-mer.${instables.length ? ` Chiffres provisoires : ${instables.join(', ')}.` : ''}`,
    },
    {
      ...commun,
      id: 'monde-aide',
      titre: "Combien la France consacre-t-elle à l'aide aux pays pauvres ?",
      retenir: `La France consacre ${pour(aideFrance!.y)} de sa richesse à l'aide au développement en ${aideFrance!.x}, contre ${pour(aideUnion!.y)} pour l'Union européenne. L'objectif de ${nombre(OBJECTIF_ONU, '%', 1)}, fixé par l'ONU, ${atteint ? 'est atteint' : "n'est pas atteint"} cette année-là.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part du revenu national consacrée à l’aide au développement', axeX: 'Année', decimales: 2 },
      points: aides.flat(),
      source: jeuEurostat('sdg_17_10', 'aide publique au développement'),
      periode: { debut: aides[0]![0]!.x, fin: aideFrance!.x },
      limite: "Dons et prêts avantageux de l'État, rapportés au revenu national. Une partie est dépensée en France, pour l'accueil des réfugiés ou les frais de scolarité d'étudiants étrangers. Le mode de calcul a changé en 2018.",
    },
  ]
}

async function telechargerRegistre(): Promise<Registre> {
  const jeu = await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${REGISTRE}/`)).json()
  const { url } = choisirParAnnee(jeu, /communaute-francaise-(\d{4})\.xlsx$/, 'registre').at(-1)!
  return lireRegistre(lireFeuilles(Buffer.from(await (await telecharger(url)).arrayBuffer()), [FEUILLE])[FEUILLE]!)
}

export const monde: Collecteur = {
  nom: 'monde',
  async collecter() {
    const tous = { agedef: 'COMPLET', age: 'TOTAL', sex: 'T' }
    const recentes = { sinceTimePeriod: String(new Date().getFullYear() - 3) }
    const duo = { geo: ['FR', UNION], ...recentes }
    const [arrivees, departs, titres, asile, population, nationalite, aide, superficie, richesse, electricite, nuits, registre] = await Promise.all([
      eurostat('statistics', 'migr_imm8', { geo: 'FR', ...tous, unit: 'NR', sinceTimePeriod: '2006' }),
      eurostat('statistics', 'migr_emi2', { geo: 'FR', ...tous, unit: 'NR', sinceTimePeriod: '2006' }),
      eurostat('statistics', 'migr_resfirst', { geo: 'FR', citizen: 'TOTAL', duration: 'TOTAL', unit: 'PER' }),
      eurostat('statistics', 'migr_asyappctza', { citizen: 'TOTAL', sex: 'T', age: 'TOTAL', applicant: 'FRST', ...recentes }),
      eurostat('statistics', 'demo_pjan', { sex: 'T', age: 'TOTAL', ...recentes }),
      eurostat('statistics', 'migr_acq', { geo: 'FR', ...tous, citizen: 'TOTAL' }),
      eurostat('statistics', 'sdg_17_10', { geo: ['FR', UNION], partner: 'ODA' }),
      eurostat('statistics', 'reg_area3', { ...duo, unit: 'KM2', landuse: 'TOTAL' }),
      eurostat('statistics', 'nama_10_gdp', { ...duo, unit: 'CP_MEUR', na_item: 'B1GQ' }),
      eurostat('statistics', 'nrg_ind_peh', { ...duo, nrg_bal: 'GEP', siec: 'TOTAL', unit: 'GWH', operator: 'TOTAL', plants: 'TOTAL' }),
      eurostat('statistics', 'tour_occ_ninat', { ...duo, unit: 'NR', nace_r2: 'I551-I553', c_resid: 'FOR' }),
      telechargerRegistre(),
    ])
    // L'Insee limite le rythme des requêtes : l'une après l'autre.
    const immigres = await melodi('DS_RP_TD_IMMI_AGESEX_PAYSNAISS_R_PRINC', { SEX: '_T', AGE: '_T', GEO: ['FRANCE', 'DEP'] })
    const habitants = await melodi('DS_ESTIMATION_POPULATION', { EP_MEASURE: 'POP_JAN_1ST', SEX: '_T', AGE: '_T', TIME_PERIOD: derniereAnnee(immigres, 'immigrés'), GEO: 'DEP' })
    return { questions: construireMonde({ immigres, habitants, arrivees, departs, titres, asile, population, nationalite, registre, aide, poids: { superficie, richesse, electricite, nuits } }) }
  },
}
