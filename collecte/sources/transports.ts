import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { telechargerAccidents, type Accidents } from '../accidents.ts'
import { telechargerAvions, type Avions } from '../avions.ts'
import { telechargerCovoiturages, type Covoiturages } from '../covoiturage.ts'
import { jeuDatagouv } from '../datagouv.ts'
import { bdm, eurostat, melodi, serie, type Observation, type SerieBdm } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, habitantsParDepartement, jeuEurostat, nomDepartement, parPeriode, POPULATION, serieInsee } from '../organismes.ts'
import { arrondir, direEcart, evolution, extremes, liste, maximum, minimum } from '../phrases.ts'

const RANGS = 10
/** La nuit, ici : de 22 h à 6 h. */
const estNuit = (h: number) => h >= 22 || h < 6
/** Presque tous les départements ont des covoiturages : beaucoup moins, le fichier est incomplet. */
const DEPARTEMENTS_MIN = 85
const [GAZOLE, SANS_PLOMB] = ['000442588', '000849411']

const ROUTES: [code: string, nom: string][] = [['RD_RUR', 'Hors des villes'], ['RD_URB', 'En ville'], ['MWAY', 'Autoroutes']]
/** Type d'usager : nom sur le graphique, puis suite de « 46 % étaient… ». */
const USAGERS: Record<string, [nom: string, suite: string]> = {
  Voiture: ["Occupants d'une voiture", 'en voiture'],
  Moto: ['Motards', 'à moto ou à scooter'],
  Piétons: ['Piétons', 'à pied'],
  Vélo: ['Cyclistes', 'à vélo'],
  Camionnette: ["Occupants d'une camionnette", 'en camionnette'],
  Trottinette: ['En trottinette ou semblable', 'à trottinette'],
  Camion: ["Occupants d'un camion", 'en camion'],
}
const MOTEURS: [code: string, nom: string][] = [['ELC', 'Électriques'], ['PET_X_HYB', 'Essence'], ['ELC_PET_HYB', 'Hybrides sans prise'], ['ELC_PET_PI', 'Hybrides rechargeables'], ['DIE_X_HYB', 'Diesel']]
/** Le fichier de l'Aviation civile écrit certaines capitales sans accent. */
const ACCENTS: Record<string, string> = { 'ETATS-UNIS': 'États-Unis', 'EMIRATS ARABES UNIS': 'Émirats arabes unis', EGYPTE: 'Égypte' }
const nomDePays = (nom: string) => ACCENTS[nom] ?? nom.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (l) => l.toUpperCase())

export interface SourcesTransports {
  accidents: Accidents
  morts: Observation[]
  covoiturages: Covoiturages
  habitants: Map<string, number>
  voitures: Observation[]
  carburants: Map<string, SerieBdm>
  train: Observation[]
  modes: Observation[]
  avions: Avions
}

export function construireTransports({ accidents: a, morts, covoiturages, habitants, voitures, carburants, train, modes, avions }: SourcesTransports): Question[] {
  const commun = { theme: 'transports' as const }
  const ACCIDENTS = jeuDatagouv('53698f4ca3a729239d2036df', "Ministère de l'Intérieur, accidents corporels de la circulation")

  const heures = a.accidents.map((y, h) => ({ h, x: `${String(h).padStart(2, '0')}:00`, y }))
  const [pointe, creux] = [maximum(heures), minimum(heures)]
  const gravite = (nuit: boolean) => {
    const somme = (n: number[]) => n.reduce((s, y, h) => s + (estNuit(h) === nuit ? y : 0), 0)
    return (100 * somme(a.morts)) / somme(a.accidents)
  }
  const tranche = (h: number) => `entre ${h} h et ${h === 23 ? 'minuit' : `${h + 1} h`}`

  const total = parPeriode(choisir(morts, { tra_infr: 'TOTAL', unit: 'NR' }), 'morts sur la route')
  const parRoute = ROUTES.map(([code, nom]) => ({ nom, points: parPeriode(choisir(morts, { tra_infr: code, unit: 'NR' }), `morts sur la route, ${nom}`) }))
  const [ancien, recent, bas] = [total[0]!, total.at(-1)!, minimum(total)]
  const campagne = parRoute[0]!.points.at(-1)!
  const sens = evolution(bas.y, recent.y)

  const tues = Object.values(a.victimes).reduce((s, n) => s + n, 0)
  const inconnu = Object.keys(a.victimes).find((t) => t !== 'Autres' && !USAGERS[t])
  if (inconnu) throw new Error(`accidents de la route : usager « ${inconnu} » inconnu`)
  const victimes = Object.entries(USAGERS).map(([type, [x, suite]]) => ({ x, suite, y: a.victimes[type] ?? 0 })).sort((p, q) => q.y - p.y)
  const partDe = ({ y }: { y: number }) => (100 * y) / tues

  const partages = Object.entries(covoiturages.departements).flatMap(([code, n]) => {
    const [x, h] = [nomDepartement(code), habitants.get(code)]
    return x && h ? [{ x, y: (1000 * n) / h }] : []
  })
  if (partages.length < DEPARTEMENTS_MIN) throw new Error(`covoiturage : ${partages.length} départements seulement`)
  const enTete = extremes(partages, partages.length, 1).slice(0, RANGS)

  const ventes = new Map(parPeriode(choisir(voitures, { mot_nrg: 'TOTAL' }), 'voitures neuves').map((p) => [p.x, p.y]))
  const parMoteur = MOTEURS.map(([code, nom]) => ({ nom, points: parPeriode(choisir(voitures, { mot_nrg: code }), `voitures neuves, ${nom}`).map((p) => ({ x: p.x, y: arrondir((100 * p.y) / ventes.get(p.x)!, 1), serie: nom })) }))
    .sort((p, q) => q.points.at(-1)!.y - p.points.at(-1)!.y)
  const moteur = (nom: string) => {
    const { points } = parMoteur.find((m) => m.nom === nom)!
    return [points[0]!, points.at(-1)!] as const
  }
  const [[electriqueAvant, electrique], [dieselAvant, diesel]] = [moteur('Électriques'), moteur('Diesel')]
  const premier = parMoteur[0]!

  const essence = serie(carburants, SANS_PLOMB).points.filter((p): p is { x: string; y: number } => p.y !== null)
  const depuis = essence[0]!.x
  const gazole = serie(carburants, GAZOLE).points.filter((p): p is { x: string; y: number } => p.y !== null && p.x >= depuis)
  const [litre, litreEssence, record] = [gazole.at(-1)!, essence.at(-1)!, maximum(gazole)]
  if (litre.x !== litreEssence.x) throw new Error('carburants : les deux séries ne finissent pas le même mois')

  // Eurostat garde deux années pour lui : elles restent vides sur la courbe.
  const voyages = choisir(train, { unit: 'MIO_PKM' }).map((o) => ({ x: o.dims.time!, y: o.y === null ? null : arrondir(o.y / 1000, 1) })).sort((p, q) => p.x.localeCompare(q.x))
  const connus = parPeriode(choisir(train, { unit: 'MIO_PKM' }), 'voyages en train')
  const [trainAvant, trainApres, trainBas] = [connus[0]!, connus.at(-1)!, minimum(connus)]
  const partMode = (code: string) => parPeriode(choisir(modes, { vehicle: code }), `part des transports, ${code}`).at(-1)!
  const [voiture, rail] = [partMode('CAR'), partMode('TRN')]
  if (voiture.x !== rail.x) throw new Error('parts des transports : les années diffèrent')

  const passagers = Object.values(avions.pays).reduce((s, n) => s + n, 0)
  const destinations = Object.entries(avions.pays).filter(([nom]) => !nom.includes('_')).map(([nom, n]) => ({ x: nomDePays(nom), y: n / 1e6 })).sort((p, q) => q.y - p.y).slice(0, RANGS)
  const enMillions = (p: { x: string; y: number }) => `${p.x} (${nombre(p.y, 'millions', 1)})`

  return [
    {
      ...commun,
      id: 'transports-heures',
      titre: 'À quelle heure ont lieu les accidents de la route ?',
      retenir: `C'est ${tranche(pointe.h)} qu'il y a le plus d'accidents avec au moins un blessé ou un mort (${nombre(pointe.y)} en ${a.annee}), et ${tranche(creux.h)} qu'il y en a le moins (${nombre(creux.y)}). Entre 22 h et 6 h, on compte ${nombre(gravite(true), undefined, 1)} morts pour 100 accidents, contre ${nombre(gravite(false), undefined, 1)} le reste du temps.`,
      graphique: { type: 'courbe', unite: '', mesure: "Accidents dans l'année, par heure", axeX: 'Heure', decimales: 0 },
      points: heures.map(({ x, y }) => ({ x, y })),
      source: ACCIDENTS,
      periode: { debut: a.annee, fin: a.annee },
      limite: "Outre-mer compris. On compte des accidents, pas des risques : la nuit, il y en a moins parce qu'il y a moins de monde sur la route. Seuls les accidents où la police ou la gendarmerie est intervenue figurent ici.",
    },
    {
      ...commun,
      id: 'transports-morts',
      titre: "La route tue-t-elle moins qu'avant ?",
      retenir: `En ${recent.x}, ${nombre(recent.y)} personnes sont mortes sur la route, ${direEcart(ancien.y, recent.y, ancien.x)} (${nombre(ancien.y)}). ${nombre((100 * campagne.y) / recent.y, '%')} de ces décès ont eu lieu hors des villes et des autoroutes. ${bas.x === recent.x ? `C'est l'année la plus basse depuis ${ancien.x}.` : `Le plus bas : ${nombre(bas.y)} en ${bas.x}${bas.x === '2020' ? ", l'année des confinements" : ''}. Depuis, le nombre est ${sens === 'stable' ? 'resté presque le même' : 'remonté'}.`}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Morts par an', axeX: 'Année', decimales: 0 },
      points: parRoute.flatMap(({ nom, points }) => points.map((p) => ({ ...p, serie: nom }))),
      source: jeuEurostat('sdg_11_40', 'morts sur la route par type de route'),
      periode: { debut: ancien.x, fin: recent.x },
      limite: "France sans l'outre-mer, d'où un total plus bas que celui du ministère de l'Intérieur. Une personne est comptée si elle meurt sur le coup ou dans les 30 jours. « Hors des villes » : routes nationales, départementales et communales hors agglomération, sans les autoroutes.",
    },
    {
      ...commun,
      id: 'transports-victimes',
      titre: 'Qui meurt sur la route ?',
      retenir: `En ${a.annee}, ${nombre(tues)} personnes sont mortes sur la route. ${nombre(partDe(victimes[0]!), '%')} étaient ${victimes[0]!.suite}, ${nombre(partDe(victimes[1]!), '%')} ${victimes[1]!.suite} et ${nombre(partDe(victimes[2]!), '%')} ${victimes[2]!.suite}.`,
      graphique: { type: 'barres', unite: '', mesure: "Morts dans l'année", axeX: 'Usager', decimales: 0 },
      points: [...victimes.map(({ x, y }) => ({ x, y })), { x: 'Autres', y: a.victimes.Autres ?? 0 }],
      source: ACCIDENTS,
      periode: { debut: a.annee, fin: a.annee },
      limite: "Outre-mer compris, y compris la Nouvelle-Calédonie et la Polynésie. « Motards » : motos, scooters, cyclomoteurs et trois-roues. « Autres » : quads, voiturettes, tracteurs, autocars, et les cas où le véhicule n'est pas précisé. Ces nombres ne disent pas quel moyen de transport est le plus dangereux : on roule bien plus en voiture qu'à moto.",
    },
    {
      ...commun,
      id: 'transports-covoiturage',
      titre: 'Où covoiture-t-on le plus ?',
      retenir: `En ${lirePeriode(covoiturages.mois)}, ${nombre(covoiturages.total)} trajets en covoiturage ont été enregistrés. En tête, pour 1 000 habitants : ${liste(enTete.slice(0, 3).map((d) => `${d.x} (${nombre(d.y)})`))}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Trajets dans le mois pour 1 000 habitants', axeX: 'Département', decimales: 0 },
      points: enTete,
      source: jeuDatagouv('5e8ee97c16601da4ee24ffb7', 'Registre de preuve de covoiturage'),
      autreSource: POPULATION,
      periode: { debut: covoiturages.mois, fin: covoiturages.mois },
      limite: `Les ${RANGS} premiers départements, selon le lieu de départ. Seulement les trajets courts passés par une application partenaire du registre : le covoiturage entre collègues ou en famille n'y est pas. Un conducteur avec deux passagers compte pour deux trajets. Une prime locale au covoiturage peut faire monter le chiffre.`,
    },
    {
      ...commun,
      id: 'transports-voitures',
      titre: 'Quelles voitures neuves achète-t-on ?',
      retenir: `En ${electrique.x}, ${nombre(electrique.y, '%', 1)} des voitures neuves sont électriques, contre ${nombre(electriqueAvant.y, '%', 1)} en ${electriqueAvant.x}. Le diesel est passé de ${nombre(dieselAvant.y, '%', 1)} à ${nombre(diesel.y, '%', 1)}. En tête : « ${premier.nom.toLowerCase()} », avec ${nombre(premier.points.at(-1)!.y, '%', 1)}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part des voitures neuves', axeX: 'Année', decimales: 1 },
      points: parMoteur.flatMap((m) => m.points),
      source: jeuEurostat('road_eqr_carpda', 'voitures neuves par motorisation'),
      periode: { debut: electriqueAvant.x, fin: electrique.x },
      limite: "Voitures neuves immatriculées dans l'année, pas toutes celles qui roulent. « Hybrides sans prise » : elles roulent à l'essence, aidées par un moteur électrique qui se recharge en roulant. Le gaz, l'hydrogène et les hybrides diesel, rares, ne sont pas montrés. Eurostat signale un changement de méthode en 2025.",
    },
    {
      ...commun,
      id: 'transports-carburants',
      titre: 'Combien coûte un litre à la pompe ?',
      retenir: `En ${lirePeriode(litre.x)}, le litre coûte en moyenne ${nombre(litre.y, '€', 2)} pour le gazole et ${nombre(litreEssence.y, '€', 2)} pour le sans-plomb 95. ${record.x === litre.x ? `C'est un record pour le gazole depuis ${depuis.slice(0, 4)}.` : `Record du gazole : ${nombre(record.y, '€', 2)} en ${lirePeriode(record.x)}.`}`,
      graphique: { type: 'courbe', unite: '€', mesure: "Prix d'un litre", axeX: 'Mois', decimales: 2 },
      points: [...gazole.map((p) => ({ ...p, serie: 'Gazole' })), ...essence.map((p) => ({ ...p, serie: 'Sans-plomb 95' }))],
      source: serieInsee(GAZOLE, "prix moyens mensuels d'un litre de gazole"),
      autreSource: serieInsee(SANS_PLOMB, "prix moyens mensuels d'un litre de sans-plomb 95"),
      periode: { debut: depuis, fin: litre.x },
      limite: "Moyenne du mois en France sans l'outre-mer, taxes comprises, sans corriger l'inflation : un euro de 2002 achetait davantage. Sans-plomb 95 classique, pas l'E10.",
    },
    {
      ...commun,
      id: 'transports-train',
      titre: 'Prend-on davantage le train ?',
      retenir: `En ${trainApres.x}, on a parcouru ${nombre(trainApres.y / 1000, 'milliards', 1)} de kilomètres en train, ${direEcart(trainAvant.y, trainApres.y, trainAvant.x)}. Le plus bas : ${nombre(trainBas.y / 1000, 'milliards', 1)} en ${trainBas.x}${trainBas.x === '2020' ? ", l'année des confinements" : ''}. Sur 100 kilomètres parcourus en voiture, en train ou en bus en ${voiture.x}, on en fait ${nombre(voiture.y, undefined, 1)} en voiture et ${nombre(rail.y, undefined, 1)} en train.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Milliards de kilomètres parcourus par les voyageurs', axeX: 'Année', decimales: 1 },
      points: voyages,
      source: jeuEurostat('rail_pa_total', 'voyageurs transportés par le train'),
      autreSource: jeuEurostat('tran_hv_psmod', 'répartition des transports terrestres de voyageurs'),
      periode: { debut: trainAvant.x, fin: trainApres.x },
      limite: 'On additionne les kilomètres de chaque voyageur : 100 personnes sur 10 kilomètres comptent pour 1 000. TGV, Intercités, TER et trains de banlieue ; métros et tramways exclus. Eurostat ne publie pas 2010 et 2011.',
    },
    {
      ...commun,
      id: 'transports-avion',
      titre: "Vers quels pays s'envole-t-on ?",
      retenir: `En ${avions.annee}, ${nombre(passagers / 1e6, 'millions')} de passagers ont pris un vol entre l'Hexagone et l'étranger. En tête : ${liste(destinations.slice(0, 3).map(enMillions))}.`,
      graphique: { type: 'barres', unite: 'millions', mesure: 'Passagers, allers et retours', axeX: 'Destination', decimales: 1 },
      points: destinations.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: jeuDatagouv('64808a5811da153f1439914c', "Direction générale de l'aviation civile, trafic aérien commercial"),
      periode: { debut: avions.annee, fin: avions.annee },
      limite: `Les ${RANGS} premiers pays. Un aller-retour compte pour deux passagers, un départ et une arrivée, et les habitants des autres pays sont comptés comme ceux de la France. On connaît le pays du vol, pas la destination finale après une correspondance. Départs d'outre-mer exclus.`,
    },
  ]
}

export const transports: Collecteur = {
  nom: 'transports',
  async collecter() {
    // Quatre serveurs différents : le gros fichier des covoiturages se lit pendant les autres.
    const annee = new Date().getFullYear()
    const [covoiturages, accidents, avions, population, carburants, morts, voitures, train, modes] = await Promise.all([
      telechargerCovoiturages(),
      telechargerAccidents(),
      telechargerAvions(),
      melodi('DS_ESTIMATION_POPULATION', { EP_MEASURE: 'POP_JAN_1ST', SEX: '_T', AGE: '_T', TIME_PERIOD: [String(annee - 1), String(annee)] }),
      Promise.all([GAZOLE, SANS_PLOMB].map((id) => bdm(`SERIES_BDM/${id}`))).then((s) => new Map(s.flatMap((m) => [...m]))),
      eurostat('statistics', 'sdg_11_40', { geo: 'FR', unit: 'NR' }),
      eurostat('statistics', 'road_eqr_carpda', { geo: 'FR', unit: 'NR', mot_nrg: ['TOTAL', ...MOTEURS.map(([code]) => code)] }),
      eurostat('statistics', 'rail_pa_total', { geo: 'FR', unit: 'MIO_PKM' }),
      eurostat('statistics', 'tran_hv_psmod', { geo: 'FR' }),
    ])
    return { questions: construireTransports({ covoiturages, accidents, avions, habitants: habitantsParDepartement(population), carburants, morts, voitures, train, modes }) }
  },
}
