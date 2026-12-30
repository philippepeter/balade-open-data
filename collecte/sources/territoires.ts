import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question, Source } from '../../src/modele.ts'
import { corps, ecolab, fichierDatagouv, jeuDatagouv, jeuEcolab, lignesCsv } from '../datagouv.ts'
import { LICENCE_ETAT } from '../drees.ts'
import { AUTRE, COLONNES_FRICHES, compterFriches, moisDuFichier, type Friches } from '../friches.ts'
import { eurostat, melodi, texte, valeur, type Ligne, type Observation } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { choisir, derniereAnnee, direProvisoire, exigerDepartements, habitantsParDepartement, jeuEurostat, jeuInsee, nomDepartement, parPeriode, POPULATION, populationDesDepartements } from '../organismes.ts'
import { arrondir, extremes, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const PERMIS_DEPUIS = '2005'
const [AUTORISATIONS, FRICHES] = ['6866a57b3f9f17477b229569', '61892a26c94e39bde1dbf7ac']
const LOGEMENTS_COMPTES = ['Collectif', 'Individuel purs']
const [SECONDAIRES, TOUS] = ['DW_SEC_DW_OCC', '_T']
const NAVETTES = 'DS_RP_NAVETTES_PRINC'
const [VOITURE, TRANSPORTS_EN_COMMUN, TOUS_MODES] = ['5', '6', '_T']

const SEUILS = [0, 200, 500, 2000, 10_000, 50_000]
const nomDeTaille = (min: number, max?: number) =>
  !min ? `Moins de ${nombre(max!)} habitants` : max ? `De ${nombre(min)} à ${nombre(max - 1)}` : `${nombre(min)} et plus`
/** En dessous, une « petite commune ». */
const PETITE = 500
/** Mayotte a longtemps gardé la population de son recensement de 2017. */
const MAYOTTE_2017 = 256_518

const OUTRE_MER: Record<string, [nom: string, ou: string]> = {
  FRY5: ['Mayotte', 'à Mayotte'], FRY3: ['Guyane', 'en Guyane'], FRY4: ['La Réunion', 'à La Réunion'], FRY1: ['Guadeloupe', 'en Guadeloupe'], FRY2: ['Martinique', 'en Martinique'],
}

interface CommuneGeo {
  code: string
  population?: number
  codeDepartement: string
}
export interface CommunesParTaille {
  annee: string
  communes: number
  habitants: number
  /** De la plus petite à la plus grande. */
  tailles: { nom: string; min: number; communes: number; habitants: number }[]
  /** Mayotte compte encore pour ses habitants de 2017. */
  mayotte2017: boolean
}

/** L'API Géo ne dit pas l'année de ses populations : celle de Paris, comparée à son historique, la donne. */
export function compterCommunes(liste: CommuneGeo[], paris: Observation[]): CommunesParTaille {
  const parisiens = liste.find((c) => c.code === '75056')?.population
  const annee = parPeriode(paris, 'population de Paris').find((p) => p.y === parisiens)?.x
  if (!annee) throw new Error('communes : année des populations introuvable')
  // Des communes n'ont aucun habitant : villages détruits en 1916, terres australes.
  const habitees = liste.flatMap((c) => (c.population && nomDepartement(c.codeDepartement) ? [{ ...c, population: c.population }] : []))
  const somme = (communes: { population: number }[]) => communes.reduce((s, c) => s + c.population, 0)
  const tailles = SEUILS.map((min, i) => {
    const max = SEUILS[i + 1]
    const dedans = habitees.filter((c) => c.population >= min && c.population < (max ?? Infinity))
    return { nom: nomDeTaille(min, max), min, communes: dedans.length, habitants: somme(dedans) }
  })
  return { annee, communes: habitees.length, habitants: somme(habitees), tailles, mayotte2017: somme(habitees.filter((c) => c.codeDepartement === '976')) === MAYOTTE_2017 }
}

export interface SourcesTerritoires {
  communes: CommunesParTaille
  permis: Observation[]
  autorisations: Ligne[]
  habitants: Map<string, number>
  logements: Observation[]
  friches: Friches & { /** 2026-12 */ mois: string }
  trajets: Observation[]
  outremer: Observation[]
}

/** Les lignes de la dernière année. */
function dernieres(lignes: Ligne[]): { annee: string; lignes: Ligne[] } {
  const annee = lignes.map((l) => texte(l, 'annee')).reduce((a, b) => (b > a ? b : a))
  return { annee, lignes: lignes.filter((l) => l.annee === annee) }
}

export function construireTerritoires({ communes, permis, autorisations, habitants, logements, friches, trajets, outremer }: SourcesTerritoires): Question[] {
  const commun = { theme: 'territoires' as const }
  const classement = (mesure: string) => ({ type: 'barres' as const, unite: '%', mesure, axeX: 'Département', coupure: COUPURE, decimales: 1 })
  const rangs = `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles.`

  const partHabitants = (n: number) => (100 * n) / communes.habitants
  const petites = communes.tailles.filter((t) => t.min < PETITE)
  const [nPetites, hPetites] = [petites.reduce((s, t) => s + t.communes, 0), petites.reduce((s, t) => s + t.habitants, 0)]
  const grandes = communes.tailles.at(-1)!

  const annuels = parPeriode(permis, 'logements autorisés').filter((p) => p.x >= PERMIS_DEPUIS).map((p) => ({ x: p.x, y: Math.round(1000 * p.y) }))
  const [permisAvant, permisApres, permisHaut, permisBas] = [annuels[0]!, annuels.at(-1)!, maximum(annuels), minimum(annuels)]

  const neufs = dernieres(autorisations)
  const parHabitant = [...Map.groupBy(neufs.lignes, (l) => texte(l, 'code'))].flatMap(([code, lignes]) => {
    const [x, h] = [nomDepartement(code), habitants.get(code)]
    const comptes = LOGEMENTS_COMPTES.map((t) => lignes.filter((l) => l.type_logement === t))
    if (!x || !h || comptes.some((c) => c.length !== 1)) return []
    const valeurs = comptes.map(([l]) => valeur(l!, 'valeur'))
    return valeurs.some((v) => v === null) ? [] : [{ x, y: (10_000 * valeurs.reduce<number>((s, v) => s + v!, 0)) / h }]
  })
  exigerDepartements(parHabitant.map((p) => p.x), 'logements autorisés')
  const [construitPlus, construitMoins] = [maximum(parHabitant), minimum(parHabitant)]

  const recensement = derniereAnnee(logements, 'logements')
  const parDepartement = (ocs: string) => new Map(choisir(logements, { OCS: ocs, TDW: '_T', TIME_PERIOD: recensement }).flatMap((o) => (o.y === null ? [] : [[o.dims.GEO!.slice(4), o.y] as const])))
  const [secondaires, tous] = [parDepartement(SECONDAIRES!), parDepartement(TOUS!)]
  const partsSecondaires = [...tous].flatMap(([code, n]) => {
    const [x, s] = [nomDepartement(code), secondaires.get(code)]
    return x && s !== undefined && code !== '976' ? [{ x, y: (100 * s) / n, s, n }] : []
  })
  exigerDepartements(partsSecondaires.map((p) => p.x), 'résidences secondaires', ['976'])
  const [secHaut, secBas] = [maximum(partsSecondaires), minimum(partsSecondaires)]
  const partSecondaires = (100 * partsSecondaires.reduce((t, p) => t + p.s, 0)) / partsSecondaires.reduce((t, p) => t + p.n, 0)

  const types = [...friches.types].map(([x, y]) => ({ x, y })).sort((a, b) => Number(a.x === AUTRE) - Number(b.x === AUTRE) || b.y - a.y)
  const premier = types[0]!

  const anneeTrajets = derniereAnnee(trajets, 'trajets')
  const actifs = (mode: string) => new Map(choisir(trajets, { TRANS: mode, WORK_AREA: '_T', TIME_PERIOD: anneeTrajets }).flatMap((o) => (o.y === null ? [] : [[o.dims.GEO!.slice(4), o.y] as const])))
  const ensemble = actifs(TOUS_MODES!)
  const partDuMode = (mode: string) =>
    [...actifs(mode)].flatMap(([code, n]) => {
      const [x, total] = [nomDepartement(code), ensemble.get(code)]
      return x && total ? [{ x, y: (100 * n) / total }] : []
    })
  const enVoiture = partDuMode(VOITURE!)
  exigerDepartements(enVoiture.map((p) => p.x), 'trajets en voiture', ['976'])
  const [voitureHaut, voitureBas] = [maximum(enVoiture), minimum(enVoiture)]
  const enCommun = partDuMode(TRANSPORTS_EN_COMMUN!).find((p) => p.x === voitureBas.x)
  if (!enCommun) throw new Error('trajets : transports en commun absents')

  const series = Object.entries(OUTRE_MER).map(([geo, [nom, ou]]) => ({ nom, ou, points: parPeriode(choisir(outremer, { geo }), `population, ${nom}`) }))
  const debut = maximum(series.map((s) => ({ y: Number(s.points[0]!.x) }))).y.toString()
  const fin = minimum(series.map((s) => ({ y: Number(s.points.at(-1)!.x) }))).y.toString()
  const ecarts = series.map(({ nom, ou, points }) => {
    const de = (annee: string) => {
      const p = points.find((v) => v.x === annee)
      if (!p) throw new Error(`population, ${nom} : ${annee} absente`)
      return p.y
    }
    return { ou, y: de(fin) - de(debut) }
  })
  const [gain, perte] = [maximum(ecarts), minimum(ecarts)]
  const flous = outremer.filter((o) => /p/.test(o.dims.OBS_FLAG ?? '') && o.dims.time! <= fin).map((o) => o.dims.time!)

  return [
    {
      ...commun,
      id: 'territoires-communes',
      titre: 'Vit-on dans de petites communes ?',
      retenir: `En ${communes.annee}, ${nombre((100 * nPetites) / communes.communes, '%', 1)} des communes ont moins de ${nombre(PETITE)} habitants, et ${nombre(partHabitants(hPetites), '%', 1)} de la population y vit. Les ${nombre(grandes.communes)} communes de ${nombre(grandes.min)} habitants ou plus en réunissent ${nombre(partHabitants(grandes.habitants), '%', 1)}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part de la population', axeX: 'Taille', decimales: 1 },
      points: communes.tailles.map((t) => ({ x: t.nom, y: arrondir(partHabitants(t.habitants), 1) })),
      source: GEO,
      periode: { debut: communes.annee, fin: communes.annee },
      limite: `Outre-mer compris${communes.mayotte2017 ? ' (pour Mayotte, en 2017)' : ''}. Une petite commune peut se trouver tout contre une grande ville. Paris, Lyon et Marseille comptent chacune pour une commune. Celles qui n'ont aucun habitant, comme les villages détruits en 1916, sont laissées de côté.`,
    },
    {
      ...commun,
      id: 'territoires-permis',
      titre: 'Construit-on moins de logements ?',
      retenir: `En ${permisApres.x}, ${nombre(permisApres.y)} logements ont été autorisés, contre ${nombre(permisAvant.y)} en ${permisAvant.x}. Le record de la période date de ${permisHaut.x} (${nombre(permisHaut.y)}), le point le plus bas de ${permisBas.x} (${nombre(permisBas.y)}).`,
      graphique: { type: 'courbe', unite: '', mesure: "Logements autorisés dans l'année", axeX: 'Année', decimales: 0 },
      points: annuels,
      source: jeuEurostat('sts_cobp_a', 'permis de construire'),
      periode: { debut: permisAvant.x, fin: permisApres.x },
      limite: 'Autorisé ne veut pas dire construit : une partie des projets est abandonnée, et les autres prennent souvent plusieurs années. Résidences pour étudiants ou personnes âgées non comprises.',
    },
    {
      ...commun,
      id: 'territoires-construction',
      titre: 'Où construit-on le plus de logements ?',
      retenir: `En ${neufs.annee}, le nombre de logements autorisés pour 10 000 habitants va de ${nombre(construitMoins.y, undefined, 1)} (${construitMoins.x}) à ${nombre(construitPlus.y, undefined, 1)} (${construitPlus.x}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Logements autorisés pour 10 000 habitants', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(parHabitant, COUPURE, 1),
      source: jeuEcolab(AUTORISATIONS!, 'logements autorisés'),
      autreSource: POPULATION,
      periode: { debut: neufs.annee, fin: neufs.annee },
      limite: `Les ${COUPURE} départements où l'on autorise le plus de logements et les ${COUPURE} où l'on en autorise le moins. Maisons individuelles isolées et immeubles : les maisons groupées et les résidences ne sont pas comptées, ce qui explique un total plus faible que celui du pays. Taux calculés avec la dernière population connue. Autorisé ne veut pas dire construit.`,
    },
    {
      ...commun,
      id: 'territoires-secondaires',
      titre: 'Où sont les résidences secondaires ?',
      retenir: `En ${recensement}, ${nombre(partSecondaires, '%', 1)} des logements sont des résidences secondaires. Cette part va de ${nombre(secBas.y, '%', 1)} (${secBas.x}) à ${nombre(secHaut.y, '%', 1)} (${secHaut.x}).`,
      graphique: classement('Résidences secondaires parmi les logements'),
      points: extremes(partsSecondaires.map(({ x, y }) => ({ x, y })), COUPURE, 1),
      source: jeuInsee('DS_RP_LOGEMENT_PRINC', 'recensement de la population'),
      periode: { debut: recensement, fin: recensement },
      limite: `${rangs} Logements occasionnels compris, comme un pied-à-terre pour le travail. Mayotte ne figure pas dans cette source.`,
    },
    {
      ...commun,
      id: 'territoires-friches',
      titre: 'Quelles friches attendent une nouvelle vie ?',
      retenir: `En ${lirePeriode(friches.mois)}, l'inventaire national compte ${nombre(friches.confirmees)} friches confirmées : des lieux bâtis ou aménagés, puis abandonnés. Le type le plus courant est « ${premier.x} » (${nombre(premier.y)}). À part, ${nombre(friches.reconverties)} friches ont déjà trouvé un nouvel usage et ${nombre(friches.potentielles)} lieux restent à vérifier.`,
      graphique: { type: 'barres', unite: '', mesure: 'Friches confirmées', axeX: 'Type de friche', decimales: 0 },
      points: types,
      source: jeuDatagouv(FRICHES!, 'Cerema, Cartofriches'),
      periode: { debut: friches.mois, fin: friches.mois },
      limite: "L'inventaire dépend de ceux qui le remplissent : certains territoires ont beaucoup recensé, d'autres presque pas. Le nombre réel de friches est donc plus élevé, et comparer des départements n'aurait pas de sens.",
    },
    {
      ...commun,
      id: 'territoires-travail',
      titre: 'Où va-t-on travailler en voiture ?',
      retenir: `En ${anneeTrajets}, la part des personnes qui vont travailler surtout en voiture va de ${nombre(voitureBas.y, '%', 1)} (${voitureBas.x}) à ${nombre(voitureHaut.y, '%', 1)} (${voitureHaut.x}). Là où elle est la plus faible, ${nombre(enCommun.y, '%', 1)} prennent les transports en commun.`,
      graphique: classement('Personnes qui vont travailler surtout en voiture'),
      points: extremes(enVoiture, COUPURE, 1),
      source: jeuInsee(NAVETTES, 'recensement de la population, trajets entre domicile et travail'),
      periode: { debut: anneeTrajets, fin: anneeTrajets },
      limite: `${rangs} Personnes de 15 ans ou plus qui ont un emploi, selon le département où elles habitent. Seul le moyen de transport principal compte. Mayotte ne figure pas dans cette source.`,
    },
    {
      ...commun,
      id: 'territoires-outre-mer',
      titre: 'La population augmente-t-elle outre-mer ?',
      retenir: `Entre ${debut} et ${fin}, ${
        gain.y > 0 ? `c'est ${gain.ou} que la population a le plus augmenté (${nombre(gain.y)} habitants de plus)` : 'aucun département d\'outre-mer n\'a gagné d\'habitants'
      }${perte.y < 0 ? ` et ${perte.ou} qu'elle a le plus baissé (${nombre(-perte.y)} de moins)` : ''}.`,
      graphique: { type: 'courbe', unite: '', mesure: `Habitants, base 100 en ${debut}`, axeX: 'Année', decimales: 1 },
      points: series.flatMap(({ nom, points }) => {
        const base = points.find((p) => p.x === debut)!.y
        return points.filter((p) => p.x >= debut && p.x <= fin).map((p) => ({ x: p.x, y: arrondir((100 * p.y) / base, 1), serie: nom }))
      }),
      source: jeuEurostat('demo_r_pjangrp3', 'population au 1er janvier'),
      periode: { debut, fin },
      limite: `Base 100 : la population de ${debut}, première année connue pour les cinq départements, est ramenée à 100. Au 1er janvier. Les autres territoires d'outre-mer ne figurent pas dans cette source.${direProvisoire(flous)}`,
    },
  ]
}

const GEO: Source = { nom: "API Géo, populations de l'Insee", url: 'https://geo.api.gouv.fr/decoupage-administratif/communes', licence: LICENCE_ETAT }

export const territoires: Collecteur = {
  nom: 'territoires',
  async collecter() {
    const [liste, paris, permis, autorisations, population, logements, friches, trajets, outremer] = await Promise.all([
      telecharger('https://geo.api.gouv.fr/communes?fields=code,population,codeDepartement&format=json', { delai: 60_000 }).then((r) => r.json() as Promise<CommuneGeo[]>),
      melodi('DS_POPULATIONS_HISTORIQUES', { GEO: 'COM-75056', POPREF_MEASURE: 'PMUN' }),
      eurostat('statistics', 'sts_cobp_a', { geo: 'FR', indic_bt: 'BPRM_DW', unit: 'THS', cpa2_1: 'CPA_F41001_X_410014' }),
      ecolab(AUTORISATIONS!, 'departement', ['type_logement', 'valeur'], 'logements autorisés'),
      populationDesDepartements(),
      melodi('DS_RP_LOGEMENT_PRINC', { GEO: 'DEP', OCS: [SECONDAIRES!, TOUS!], TDW: '_T' }),
      fichierDatagouv(FRICHES!, /friches-standard\.csv$/, 'friches', 120_000).then(async (r) => ({
        ...(await compterFriches(lignesCsv(corps(r, 'friches'), { colonnes: COLONNES_FRICHES, quoi: 'friches', separateur: ';' }))),
        mois: moisDuFichier(r.url),
      })),
      melodi(NAVETTES, { GEO: 'DEP', WORK_AREA: '_T', TRANS: [VOITURE!, TRANSPORTS_EN_COMMUN!, TOUS_MODES!] }),
      eurostat('statistics', 'demo_r_pjangrp3', { sex: 'T', age: 'TOTAL', unit: 'NR', geo: Object.keys(OUTRE_MER) }),
    ])
    exigerDepartements(liste.flatMap((c) => nomDepartement(c.codeDepartement) ?? []), 'communes')
    return { questions: construireTerritoires({ communes: compterCommunes(liste, paris), permis, autorisations, habitants: habitantsParDepartement(population), logements, friches, trajets, outremer }) }
  },
}
