import * as tableur from '@e965/xlsx'
import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { enqueteMobile, serieAnnuelle, serieTrimestrielle } from '../arcep.ts'
import { lireFeuilles, type Tableau } from '../classeurs.ts'
import { corps, dernierFichier, fichierDatagouv, jeuDatagouv } from '../datagouv.ts'
import { eurostat, type Mesure, type Observation } from '../lecteurs.ts'
import { regrouperFibre } from '../fibre.ts'
import type { Collecteur } from '../moteur.ts'
import { FERMETURES, lireAlertes, lireMobile, lireZones, type Alerte, type Mobile, type Zones } from '../numerique.ts'
import { choisir, exigerDepartements, jeuEurostat, nomDepartement, parPeriode } from '../organismes.ts'
import { arrondir, compte, extremes, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const RANGS = 10
/** En dessous, le taux d'une ligne de train dépend trop du hasard. */
const MESURES_MIN = 1000
const [DEPLOIEMENT, CUIVRE, OBSERVATOIRE, ALERTES] = ['547d8d7ac751df405d090fcb', '691dba38a5d5e13a5f63418f', '571f335288ee3815cba19f12', '6a30f124aa508ab03a31ff2e']

const FEUILLES = ['FttH', 'Couverture', 'Départements', 'Fermeture du cuivre']
/** Lieu de l'enquête, nom sur le graphique, puis dans une phrase. */
const LIEUX: [cle: string, nom: string, ou: string][] = [
  ['Zones denses, outdoor', 'Grandes villes', 'dans les grandes villes'],
  ['Zones intermediaires, outdoor', 'Villes moyennes', 'dans les villes moyennes'],
  ['Zones rurales, outdoor', 'Campagne', 'à la campagne'],
  ['Transports - Metros, intrain', 'Métro', 'dans le métro'],
  ['Transports - Transiliens et RER, intrain', 'RER et Transilien', 'en RER ou en Transilien'],
  ['Transports - Routes, incar', 'Routes', 'sur les routes'],
  ['Transports - TGV, intrain', 'TGV', 'en TGV'],
  ['Transports - Intercites et TER, intrain', 'TER et Intercités', 'en TER ou en Intercités'],
]
const ACTIVITES: Record<string, string> = {
  I_IUEM: 'E-mails', I_IUBK: 'Banque en ligne', I_IUSTVV: 'Vidéo et télévision', I_IUCHAT1: 'Messageries', I_IUSNET: 'Réseaux sociaux',
  I_IUMAPP: 'Rendez-vous médical', I_IUNW1: 'Actualité', I_IUMUSS1: 'Musique', I_IUPDG: 'Jeux', I_IUSELL: 'Vendre un objet ou un service',
}
const THEMES: [theme: string, nom: string][] = [['Usurpation de numéro', 'Numéro usurpé'], ['Démarchage téléphonique / abusif', 'Démarchage']]

export interface SourcesNumerique {
  /** Les feuilles « FttH », « Couverture », « Départements » et « Fermeture du cuivre » de l'observatoire. */
  fibre: Record<string, Tableau>
  zones: Zones
  mobile: Mobile
  /** Année de l'enquête mobile. */
  enquete: string
  usages: Observation[]
  jamais: Observation[]
  annuel: Tableau
  alertes: Alerte[]
}

const plein = (m: Mesure | undefined, quoi: string) => {
  if (!m || m.y === null) throw new Error(`${quoi} : valeur absente`)
  return { x: m.x, y: m.y }
}

/** Part de locaux raccordables, au dernier trimestre, dans les 101 départements. */
function fibreParDepartement(feuille: Tableau, trimestre: string): { x: string; y: number }[] {
  const [annee, t] = trimestre.split('-')
  const entete = feuille.find((l) => l[0] === 'Code département')
  const total = entete?.findIndex((v) => typeof v === 'string' && v.startsWith('Meilleure estimation des locaux')) ?? -1
  const dernier = entete?.indexOf(`${t} ${annee}`) ?? -1
  if (total < 0 || dernier < 0) throw new Error(`fibre : ${trimestre} absent des départements`)
  const parts = feuille.flatMap((l) => {
    const x = typeof l[0] === 'string' ? nomDepartement(l[0]) : undefined
    const [n, sur] = [l[dernier], l[total]]
    return x && typeof n === 'number' && typeof sur === 'number' && sur > 0 ? [{ x, y: Math.min(100, (100 * n) / sur) }] : []
  })
  exigerDepartements(parts.map((p) => p.x), 'fibre')
  return parts
}

export function construireNumerique({ fibre, zones: { zones, trimestre }, mobile, enquete, usages, jamais, annuel, alertes }: SourcesNumerique): Question[] {
  const commun = { theme: 'numerique' as const }
  const DEPLOIEMENTS = jeuDatagouv(DEPLOIEMENT, 'Arcep, déploiement de la fibre')
  const ENQUETE = jeuDatagouv('mon-reseau-mobile', 'Arcep, enquête de qualité des services mobiles')

  const locaux = serieTrimestrielle(fibre.FttH!, 'Total des locaux raccordables', 'France')
  const [debutFibre, finFibre] = [plein(locaux[0], 'fibre'), plein(locaux.at(-1), 'fibre')]
  const taux = plein(serieTrimestrielle(fibre.Couverture!, 'France entière', 'Taux de locaux éligibles au FttH').at(-1), 'fibre')
  if (taux.x !== finFibre.x) throw new Error('fibre : les feuilles ne finissent pas au même trimestre')
  const parDepartement = fibreParDepartement(fibre['Départements']!, finFibre.x)
  const [haut, bas] = [maximum(parDepartement), minimum(parDepartement)]
  const sous90 = parDepartement.filter((d) => d.y < 90).length

  const somme = (lire: (z: (typeof zones)[number]) => number) => zones.reduce((s, z) => s + lire(z), 0)
  const tousLocaux = somme((z) => z.locaux)
  const cumul = FERMETURES.map((x) => ({ x, y: (100 * somme((z) => z.fermetures[x]!)) / tousLocaux }))
  const recul = cumul.find((p, i) => i > 0 && p.y < cumul[i - 1]!.y)
  if (recul) throw new Error(`cuivre : le cumul baisse en ${recul.x}`)
  const ferme = plein(serieTrimestrielle(fibre['Fermeture du cuivre']!, 'France entière', 'Taux de locaux dans les communes fermées techniquement au réseau cuivre').at(-1), 'cuivre')
  const invendu = plein(serieTrimestrielle(fibre['Fermeture du cuivre']!, 'France entière', 'Taux de locaux dans les communes fermées commercialement au réseau cuivre').at(-1), 'cuivre')
  const avenir = cumul.filter((p) => p.x > ferme.x.slice(0, 4))
  const moitie = avenir.find((p) => p.y >= 50)
  if (!moitie) throw new Error('cuivre : le plan de fermeture a changé')

  const fin = cumul.at(-1)!

  const lieux = LIEUX.map(([cle, x, ou]) => {
    const y = mobile.lieux[cle]
    if (y === undefined) throw new Error(`enquête mobile : « ${cle} » absent`)
    return { x, y, ou }
  }).sort((a, b) => b.y - a.y)
  const [bien, mal, avantDernier] = [lieux[0]!, lieux.at(-1)!, lieux.at(-2)!]
  const dedans = mobile.lieux['Zones rurales, indoor']
  const trains = mobile.lignes.filter((l) => l.mesures >= MESURES_MIN)
  const pires = [...trains].sort((a, b) => a.taux - b.taux).slice(0, RANGS)
  if (pires.length < RANGS) throw new Error(`enquête mobile : ${pires.length} lignes de train seulement`)
  const meilleure = trains.reduce((a, b) => (b.taux > a.taux ? b : a))
  const marge = Math.max(...pires.map((l) => l.precision))

  const parAnnee = Map.groupBy(usages.filter((o) => o.y !== null && o.dims.indic_is! in ACTIVITES), (o) => o.dims.time!)
  const anneeUsages = [...parAnnee].filter(([, o]) => new Set(o.map((v) => v.dims.indic_is)).size === Object.keys(ACTIVITES).length).map(([a]) => a).sort().at(-1)
  if (!anneeUsages) throw new Error("usages d'internet : aucune année complète")
  const activites = parAnnee.get(anneeUsages)!.map((o) => ({ x: ACTIVITES[o.dims.indic_is!]!, y: o.y! })).sort((a, b) => b.y - a.y)
  const eloignes = parPeriode(choisir(jamais, { indic_is: 'I_IUX' }), "personnes qui n'ont jamais utilisé internet")
  const [eloignesAvant, eloignesApres] = [eloignes[0]!, eloignes.at(-1)!]

  const sms = serieAnnuelle(annuel, 'SMS').map((m) => ({ x: m.x, y: plein(m, 'SMS').y / 1000 }))
  const [smsFin, smsRecord] = [sms.at(-1)!, maximum(sms)]
  const donnees = plein(serieAnnuelle(annuel, 'Trafic de données mensuel moyen par carte', 'Cartes SIM (hors MtoM)').at(-1), 'données mobiles')

  const mois = Map.groupBy(alertes, (a) => a.mois.slice(0, 4))
  const annees = [...mois].filter(([, a]) => new Set(a.map((v) => v.mois)).size === 12).map(([a]) => a).sort()
  if (annees.length < 2) throw new Error('alertes : pas assez d\'années entières')
  const signalements = THEMES.map(([theme, serie]) => ({
    serie,
    points: annees.map((x) => {
      const du = mois.get(x)!.filter((a) => a.theme === theme)
      if (!du.length) throw new Error(`alertes : « ${theme} » absent en ${x}`)
      return { x, y: du.reduce((s, a) => s + a.nombre, 0), serie }
    }),
  }))
  const [usurpe, demarchage] = signalements.map((s) => [s.points[0]!, s.points.at(-1)!] as const)

  return [
    {
      ...commun,
      id: 'numerique-fibre',
      titre: 'Où en est la fibre ?',
      retenir: `Au ${lirePeriode(finFibre.x)}, ${nombre(finFibre.y / 1e6, 'millions', 1)} de logements et de locaux professionnels peuvent être raccordés à la fibre, soit ${nombre(100 * taux.y, '%', 1)} du total. Il y en avait ${nombre(debutFibre.y / 1e6, 'millions', 1)} au ${lirePeriode(debutFibre.x)}.`,
      graphique: { type: 'courbe', unite: 'millions', mesure: 'Logements et locaux raccordables', axeX: 'Trimestre', decimales: 1 },
      points: locaux.map((p) => ({ x: p.x, y: arrondir(plein(p, 'fibre').y / 1e6, 1) })),
      source: DEPLOIEMENTS,
      periode: { debut: debutFibre.x, fin: finFibre.x },
      limite: "Outre-mer compris. Raccordable ne veut pas dire raccordé : la fibre arrive tout près, il reste à demander l'installation à un opérateur, qui peut encore rencontrer un obstacle.",
    },
    {
      ...commun,
      id: 'numerique-fibre-departements',
      titre: 'Où attend-on encore la fibre ?',
      retenir: `Au ${lirePeriode(finFibre.x)}, la part de logements et de locaux raccordables va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}). Elle est sous 90 % dans ${compte(sous90, 'département')} sur 101.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Logements et locaux raccordables à la fibre', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(parDepartement, COUPURE, 1),
      source: DEPLOIEMENTS,
      periode: { debut: finFibre.x, fin: finFibre.x },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles. Le nombre total de locaux est une estimation de l'Arcep. Saint-Martin, Saint-Barthélemy et Saint-Pierre-et-Miquelon, qui ne sont pas des départements, ne sont pas classés.`,
    },
    {
      ...commun,
      id: 'numerique-cuivre',
      titre: "Quand le vieux réseau téléphonique s'arrête-t-il ?",
      retenir: `Le réseau en cuivre, celui du téléphone fixe et de l'ADSL, s'arrête par étapes. Au ${lirePeriode(ferme.x)}, il est déjà fermé pour ${nombre(100 * ferme.y, '%', 1)} des logements et des locaux. Il n'est déjà plus vendu dans des communes qui en réunissent ${nombre(100 * invendu.y, '%', 1)}. Il est prévu de le fermer pour ${moitie.x === fin.x ? '' : `${nombre(moitie.y, '%', 1)} fin ${moitie.x} et pour `}${nombre(fin.y, '%')} fin ${fin.x}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Logements et locaux où le cuivre sera fermé, en cumul', axeX: 'Année', decimales: 1 },
      points: cumul.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: jeuDatagouv(CUIVRE, 'Agence nationale de la cohésion des territoires, France Très Haut Débit'),
      autreSource: DEPLOIEMENTS,
      periode: { debut: cumul[0]!.x, fin: cumul.at(-1)!.x },
      limite: `L'arrêt de la vente précède la fermeture : ceux qui ont déjà une offre la gardent jusque-là. Plan connu au ${lirePeriode(trimestre)}, d'après le calendrier d'Orange, qui peut changer. Les fermetures d'une année peuvent avoir lieu dès ses premiers mois. Le téléphone fixe ne disparaît pas : il passe par la fibre ou par un autre réseau, et il faut changer d'offre avant la date.`,
    },
    {
      ...commun,
      id: 'numerique-mobile',
      titre: 'Où capte-t-on mal ?',
      retenir: `En ${enquete}, l'Arcep a chargé des pages web avec un téléphone un peu partout. Elles s'affichent en moins de 10 secondes dans ${nombre(bien.y, '%', 1)} des cas ${bien.ou}, mais dans ${nombre(avantDernier.y, '%', 1)} des cas ${avantDernier.ou} et ${nombre(mal.y, '%', 1)} ${mal.ou}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Pages web chargées en moins de 10 secondes', axeX: 'Lieu', decimales: 1 },
      points: lieux.map((l) => ({ x: l.x, y: arrondir(l.y, 1) })),
      source: ENQUETE,
      periode: { debut: enquete, fin: enquete },
      limite: `Moyenne des quatre opérateurs, mesurée dehors, en voiture ou à bord des trains, sans l'outre-mer. « Grandes villes » : les 15 plus grosses agglomérations. « Campagne » : communes et agglomérations de moins de 10 000 habitants.${dedans === undefined ? '' : ` À l'intérieur des bâtiments, le taux est de ${nombre(dedans, '%', 1)} à la campagne.`}`,
    },
    {
      ...commun,
      id: 'numerique-trains',
      titre: 'Dans quels trains le réseau manque-t-il le plus ?',
      retenir: `En ${enquete}, sur la ligne « ${pires[0]!.nom} », ${nombre(pires[0]!.taux, '%', 1)} des pages web se chargent en moins de 10 secondes. C'est la ligne la moins bien couverte, suivie de « ${pires[1]!.nom} » (${nombre(pires[1]!.taux, '%', 1)}). La mieux couverte est « ${meilleure.nom} » (${nombre(meilleure.taux, '%', 1)}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Pages web chargées en moins de 10 secondes', axeX: 'Ligne', decimales: 1 },
      points: pires.map((l) => ({ x: l.nom, y: arrondir(l.taux, 1) })),
      source: ENQUETE,
      periode: { debut: enquete, fin: enquete },
      limite: `Les ${RANGS} lignes les moins bien couvertes parmi les ${trains.length} qui ont eu au moins ${nombre(MESURES_MIN)} mesures, en moyenne pour les quatre opérateurs. Une marge d'erreur allant jusqu'à ${nombre(marge, 'points', 1)} peut changer l'ordre de deux lignes proches. RER, Transilien et métros sont à part.`,
    },
    {
      ...commun,
      id: 'numerique-usages',
      titre: 'Que fait-on sur internet ?',
      retenir: `En ${anneeUsages}, l'activité la plus répandue est « ${activites[0]!.x.toLowerCase()} » (${nombre(activites[0]!.y, '%', 1)} des 16-74 ans), devant « ${activites[1]!.x.toLowerCase()} » (${nombre(activites[1]!.y, '%', 1)}). Et ${nombre(eloignesApres.y, '%', 1)} n'ont jamais utilisé internet, contre ${nombre(eloignesAvant.y, '%', 1)} en ${eloignesAvant.x}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des 16-74 ans', axeX: 'Activité', decimales: 1 },
      points: activites.map((a) => ({ x: a.x, y: arrondir(a.y, 1) })),
      source: jeuEurostat('isoc_ci_ac_i', "activités sur internet"),
      autreSource: jeuEurostat('isoc_ci_ifp_iu', "utilisation d'internet"),
      periode: { debut: anneeUsages, fin: anneeUsages },
      limite: 'Dix activités choisies parmi celles de l\'enquête, faites au moins une fois au cours des trois derniers mois. Les personnes interrogées ont de 16 à 74 ans : les plus âgées ne sont pas comptées.',
    },
    {
      ...commun,
      id: 'numerique-sms',
      titre: 'Envoie-t-on encore des SMS ?',
      retenir: `${smsRecord.x === smsFin.x ? `Un record : ${nombre(smsFin.y, 'milliards', 1)} de SMS en ${smsFin.x}.` : `Après un record de ${nombre(smsRecord.y, 'milliards', 1)} en ${smsRecord.x}, on en a envoyé ${nombre(smsFin.y, 'milliards', 1)} en ${smsFin.x}.`} Pendant ce temps, chaque carte SIM consomme en moyenne ${nombre(donnees.y, 'gigaoctets', 1)} de données par mois en ${donnees.x}.`,
      graphique: { type: 'courbe', unite: 'milliards', mesure: 'SMS envoyés dans l\'année', axeX: 'Année', decimales: 1 },
      points: sms.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: jeuDatagouv(OBSERVATOIRE, 'Arcep, observatoire des communications électroniques'),
      periode: { debut: sms[0]!.x, fin: smsFin.x },
      limite: 'SMS entre personnes : ceux envoyés par les entreprises et les services ne sont pas comptés. Les messages des applications comme WhatsApp, Messenger ou Signal ne sont pas des SMS.',
    },
    {
      ...commun,
      id: 'numerique-arnaques',
      titre: 'Quels appels indésirables signale-t-on ?',
      retenir: `En ${usurpe![1].x}, ${nombre(usurpe![1].y)} alertes signalent un numéro usurpé, contre ${nombre(usurpe![0].y)} en ${usurpe![0].x}. Le démarchage abusif en compte ${nombre(demarchage![1].y)}, contre ${nombre(demarchage![0].y)}.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Alertes dans l\'année', axeX: 'Année', decimales: 0 },
      points: signalements.flatMap((s) => s.points),
      source: jeuDatagouv(ALERTES, "Arcep, bilan annuel de J'alerte l'Arcep"),
      periode: { debut: annees[0]!, fin: annees.at(-1)! },
      limite: "Des alertes, pas des appels : leur nombre dépend aussi du succès du site « J'alerte l'Arcep ». Numéro usurpé : quelqu'un appelle en affichant le numéro d'une autre personne. Les SMS indésirables se signalent ailleurs, au 33700.",
    },
  ]
}

const tampon = async (r: Response) => Buffer.from(await r.arrayBuffer())
/** Les tableaux du bilan annuel sont dans une archive. */
function extraireAlertes(archive: Buffer): Alerte[] {
  const { FullPaths, FileIndex } = tableur.CFB.read(archive, { type: 'buffer' }) as { FullPaths: string[]; FileIndex: { content: Uint8Array }[] }
  const i = FullPaths.findIndex((c) => /\/3_evolution_soustheme_principal_[\d_]+_appels_abusifs\.csv$/.test(c))
  if (i < 0) throw new Error('alertes : fichier des appels abusifs introuvable')
  return lireAlertes(Buffer.from(FileIndex[i]!.content))
}

export const numerique: Collecteur = {
  nom: 'numerique',
  async collecter() {
    const [fibre, zones, enquete, usages, jamais, annuel, alertes] = await Promise.all([
      dernierFichier(DEPLOIEMENT, /^\d{4}T\d-obs-hd-thd-deploiement$/, 'fibre', 120_000).then(tampon),
      fichierDatagouv(CUIVRE, /ftth-cu\.csv$/, 'cuivre', 120_000).then((r) => lireZones(corps(r, 'cuivre'))),
      enqueteMobile(),
      eurostat('statistics', 'isoc_ci_ac_i', { geo: 'FR', unit: 'PC_IND', ind_type: 'IND_TOTAL', indic_is: Object.keys(ACTIVITES) }),
      eurostat('statistics', 'isoc_ci_ifp_iu', { geo: 'FR', unit: 'PC_IND', ind_type: 'IND_TOTAL', indic_is: 'I_IUX' }),
      dernierFichier(OBSERVATOIRE, /^Indicateurs annuels 1998-\d{4}$/, 'observatoire').then(tampon),
      fichierDatagouv(ALERTES, /\.zip$/, 'alertes', 120_000).then(tampon),
    ])
    return {
      questions: construireNumerique({
        fibre: lireFeuilles(fibre, FEUILLES), zones, mobile: lireMobile(enquete.classeur), enquete: enquete.annee, usages, jamais,
        annuel: lireFeuilles(annuel, ['Open Data'])['Open Data']!, alertes: extraireAlertes(alertes),
      }),
      documents: regrouperFibre(zones),
    }
  },
}
