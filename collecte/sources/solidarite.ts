import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { telechargerEntrees, type Entrees } from '../acceslibre.ts'
import { jeuDrees, LICENCE_ETAT } from '../drees.ts'
import { melodi, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, derniereAnnee, exigerDepartements, jeuInsee, nomDepartement, parPeriode } from '../organismes.ts'
import { arrondir, evolution, extremes, liste, maximum, minimum } from '../phrases.ts'
import { telechargerRetraites, type Retraite } from '../retraites.ts'

const COUPURE = 5
/** Guadeloupe, Martinique, Guyane, Mayotte : l'Insee ne publie pas ces taux ici. */
const SANS_PAUVRETE = ['971', '972', '973', '976']
const FRANCE = 'FRANCE-F_X_D976'

/** Ce que les personnes interrogées ne peuvent pas se permettre. */
const PRIVATIONS: Record<string, string> = {
  DIF_NON_PREVUE: 'Dépense imprévue',
  DIF_VACANCES: 'Semaine de vacances',
  DIF_MEUBLE: 'Meubles à remplacer',
  DIF_LOISIRS: 'Loisir régulier',
  DIF_TEMPERATURE: 'Logement bien chauffé',
  DIF_VIANDE: 'Viande ou équivalent',
  DIF_DEPENSE: 'Petite dépense pour soi',
  DIF_VETEMENT: 'Vêtements neufs',
  DIF_PAIE: 'Factures à temps',
  DIF_INVITATION: 'Verre ou repas entre amis',
  DIF_VOITURE: 'Voiture',
  DIF_CHAUSSURES: 'Deux paires de chaussures',
  DIF_INTERNET: 'Internet',
}

/** Lieux du quotidien, sous leur nom dans Acceslibre. */
export const LIEUX: Record<string, string> = {
  Hôpital: 'Hôpital',
  Supermarché: 'Supermarché',
  "Banques, caisses d'épargne": 'Banque',
  'Bibliothèque médiathèque': 'Bibliothèque',
  Coiffure: 'Coiffeur',
  Mairie: 'Mairie',
  Hôtel: 'Hôtel',
  Pharmacie: 'Pharmacie',
  'Boulangerie Pâtisserie': 'Boulangerie',
  'Café, bar, brasserie': 'Café, bar, brasserie',
  Restaurant: 'Restaurant',
  'Bureau de poste': 'Bureau de poste',
}
const FICHES_MIN = 2000

export function construireSolidarite(pauvrete: Observation[], niveaux: Observation[], privations: Observation[], retraites: Retraite[], coefficients: Observation[], entrees: Entrees): Question[] {
  const commun = { theme: 'solidarite' as const }

  const anneePauvrete = derniereAnnee(pauvrete, 'pauvreté')
  const taux = choisir(pauvrete, { TIME_PERIOD: anneePauvrete }).flatMap(({ dims, y }) => {
    const x = nomDepartement(dims.GEO!.replace('DEP-', ''))
    return x && y !== null ? [{ x, y }] : []
  })
  exigerDepartements(taux.map((t) => t.x), 'pauvreté', SANS_PAUVRETE)
  const [haut, bas] = [maximum(taux), minimum(taux)]
  const absents = SANS_PAUVRETE.map((c) => nomDepartement(c)!).filter((nom) => !taux.some((t) => t.x === nom)).sort((a, b) => a.localeCompare(b, 'fr'))

  const [modestes, aises] = ['D1_SL', 'D9_SL'].map((m) => parPeriode(choisir(niveaux, { ERFS_MEASURE: m }), m)) as [{ x: string; y: number }[], { x: string; y: number }[]]
  if (modestes.map((p) => p.x).join() !== aises.map((p) => p.x).join()) throw new Error('niveaux de vie : les deux séries ne couvrent pas les mêmes années')
  const rapports = aises.map((a, i) => a.y / modestes[i]!.y)
  const [r0, r1] = [rapports[0]!, rapports.at(-1)!]
  const [m1, a0, a1] = [modestes.at(-1)!, aises[0]!, aises.at(-1)!]
  const comparaison = { stable: `presque le même écart qu'en ${a0.x}`, hausse: `plus grand qu'en ${a0.x}`, baisse: `plus petit qu'en ${a0.x}` }[evolution(arrondir(r0, 1), arrondir(r1, 1))]

  const recentes = choisir(privations, { GEO: FRANCE, AGE: 'Y_GE16' })
  const anneePrivations = derniereAnnee(recentes, 'privations')
  const lirePrivation = (code: string) => {
    const y = choisir(recentes, { TIME_PERIOD: anneePrivations, SRCV_MEASURE: code })[0]?.y
    if (y === undefined || y === null) throw new Error(`privations ${anneePrivations} : ${code} absent`)
    return y
  }
  const reponses = Object.entries(PRIVATIONS).map(([code, x]) => ({ x, y: lirePrivation(code) })).sort((a, b) => b.y - a.y)

  // Montants de chaque année ramenés aux prix de la dernière.
  const fin = retraites.at(-1)!
  const pouvoir = new Map(parPeriode(coefficients, "pouvoir d'achat de l'euro").map((p) => [p.x, p.y]))
  const pensions = retraites.flatMap(({ annee, femmes, hommes }) => {
    const [de, vers] = [pouvoir.get(annee), pouvoir.get(fin.annee)]
    if (!de || !vers) throw new Error(`retraites : prix absents en ${annee}`)
    return [{ x: annee, y: arrondir((femmes * vers) / de), serie: 'Femmes' }, { x: annee, y: arrondir((hommes * vers) / de), serie: 'Hommes' }]
  })
  const ecart = (r: Retraite) => 100 * (1 - r.femmes / r.hommes)
  const enMots = (e: number) => `${nombre(Math.abs(e), '%', 1)} de ${e < 0 ? 'plus' : 'moins'}`

  const lieux = Object.entries(LIEUX).map(([cle, x]) => {
    const { oui, non } = entrees.get(cle) ?? { oui: 0, non: 0 }
    if (oui + non < FICHES_MIN) throw new Error(`lieux accessibles : ${oui + non} fiches pour ${cle}`)
    return { x, y: arrondir((100 * oui) / (oui + non), 1), fiches: oui + non }
  }).sort((a, b) => b.y - a.y)
  const fiches = lieux.reduce((s, l) => s + l.fiches, 0)
  const [facile, difficiles] = [lieux[0]!, lieux.slice(-2).reverse()]

  return [
    {
      ...commun,
      id: 'solidarite-pauvrete',
      titre: 'Où vit-on avec le moins ?',
      retenir: `En ${anneePauvrete}, parmi les ${taux.length} départements mesurés, la part de personnes pauvres va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Personnes sous le seuil de pauvreté', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(taux, COUPURE),
      source: jeuInsee('DS_FILOSOFI_CC', 'revenus localisés'),
      periode: { debut: anneePauvrete, fin: anneePauvrete },
      limite: `Une personne est dite pauvre quand elle vit avec moins de 60 % du niveau de vie médian, celui qui partage la population en deux moitiés. Le coût de la vie, différent d'un lieu à l'autre, n'est pas pris en compte.${absents.length ? ` Absents de cette source : ${liste(absents)}, où la pauvreté est souvent plus forte.` : ''}`,
    },
    {
      ...commun,
      id: 'solidarite-ecart',
      titre: "L'écart se creuse-t-il entre les plus modestes et les plus aisés ?",
      retenir: `En ${a1.x}, une personne sur dix vit avec moins de ${nombre(m1.y, '€')} par an, et une sur dix avec plus de ${nombre(a1.y, '€')}, soit ${nombre(r1, 'fois', 1)} plus. C'est ${comparaison} (${nombre(r0, 'fois', 1)}).`,
      graphique: { type: 'courbe', unite: '€', mesure: 'Niveau de vie par an', axeX: 'Année' },
      points: aises.flatMap((a, i) => [{ ...a, serie: 'Une personne sur dix a plus' }, { ...modestes[i]!, serie: 'Une personne sur dix a moins' }]),
      source: jeuInsee('DS_ERFS_RETROPOLE', 'enquête sur les revenus fiscaux et sociaux'),
      periode: { debut: a0.x, fin: a1.x },
      limite: `Niveau de vie : ce qui reste après impôts et aides, ajusté à la taille du foyer. Montants en euros de ${a1.x}, France métropolitaine. Ces seuils ne montrent pas les très hauts revenus.`,
    },
    {
      ...commun,
      id: 'solidarite-privations',
      titre: "De quoi se prive-t-on faute d'argent ?",
      retenir: `En ${anneePrivations}, les deux privations les plus fréquentes sont « ${enMinuscule(reponses[0]!.x)} » (${nombre(reponses[0]!.y, '%', 1)} des personnes) et « ${enMinuscule(reponses[1]!.x)} » (${nombre(reponses[1]!.y, '%', 1)}). ${nombre(lirePrivation('PMS'), '%', 1)} des personnes cumulent au moins 5 de ces ${reponses.length} difficultés.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Personnes qui ne peuvent pas se le permettre', axeX: 'Privation', decimales: 1 },
      points: reponses,
      source: jeuInsee('DS_SRCV_PMS', 'privation matérielle et sociale'),
      periode: { debut: anneePrivations, fin: anneePrivations },
      limite: "Enquête auprès des personnes de 16 ans ou plus, hors Mayotte. La dépense imprévue est d'environ 1 000 €. « Viande ou équivalent » : viande, poisson ou plat végétarien un jour sur deux. Seules les personnes en logement ordinaire sont interrogées.",
    },
    {
      ...commun,
      id: 'solidarite-retraites',
      titre: 'Femmes et hommes ont-ils la même retraite ?',
      retenir: `Fin ${fin.annee}, la retraite brute moyenne des femmes est de ${nombre(fin.femmes, '€')} par mois, ${enMots(ecart(fin))} que celle des hommes (${nombre(fin.hommes, '€')}). En ${retraites[0]!.annee}, c'était ${enMots(ecart(retraites[0]!))}.`,
      graphique: { type: 'courbe', unite: '€', mesure: 'Retraite brute moyenne par mois', axeX: 'Année' },
      points: pensions,
      source: jeuDrees('donnes_eacr', 'enquête annuelle auprès des caisses de retraite'),
      autreSource: jeuInsee('DS_COEFF_EURO_FRANC', "pouvoir d'achat de l'euro et du franc"),
      periode: { debut: retraites[0]!.annee, fin: fin.annee },
      limite: `Retraités vivant en France. Retraite de base et complémentaire tirée de son propre travail, avant prélèvements sociaux et impôts, en euros de ${fin.annee}. La pension de réversion, que touchent surtout des veuves, et la majoration pour trois enfants ne sont pas comptées. Salaires plus bas, temps partiel et carrières plus courtes pèsent sur la retraite des femmes.`,
    },
    {
      ...commun,
      id: 'solidarite-accessibilite',
      titre: 'Peut-on entrer partout en fauteuil roulant ?',
      retenir: `Parmi ${lieux.length} types de lieux du quotidien, celui où l'on entre le plus facilement est « ${facile.x.toLowerCase()} » : ${nombre(facile.y, '%', 1)} des entrées décrites sont sans marche, ou avec une rampe ou un ascenseur. Les moins faciles : ${liste(difficiles.map((d) => `« ${d.x.toLowerCase()} » (${nombre(d.y, '%', 1)})`))}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Entrées sans marche, ou avec rampe ou ascenseur', axeX: 'Lieu', decimales: 1 },
      points: lieux.map(({ x, y }) => ({ x, y })),
      source: { nom: 'Acceslibre', url: 'https://www.data.gouv.fr/datasets/60a528e8b656ce01b4c0c0a6', licence: LICENCE_ETAT },
      periode: { debut: "aujourd'hui", fin: "aujourd'hui" },
      limite: `${nombre(fiches)} fiches remplies par des volontaires, des communes et des professionnels : ce n'est pas un recensement, et les lieux non décrits sont peut-être moins accessibles. Entrer ne veut pas dire que tout l'intérieur l'est.`,
    },
  ]
}

const enMinuscule = (texte: string) => texte.charAt(0).toLowerCase() + texte.slice(1)

export const solidarite: Collecteur = {
  nom: 'solidarite',
  async collecter() {
    const TOTAL = '_T'
    // Trois serveurs différents : les gros fichiers se chargent pendant les appels à l'Insee.
    const lourds = Promise.all([telechargerRetraites(), telechargerEntrees()])
    lourds.catch(() => {})
    const pauvrete = await melodi('DS_FILOSOFI_CC', { GEO: 'DEP', FILOSOFI_MEASURE: 'PR_MD60' })
    const niveaux = await melodi('DS_ERFS_RETROPOLE', { GEO: 'FRANCE-FM', ERFS_MEASURE: ['D1_SL', 'D9_SL'], EMPSTA_ENQ: TOTAL, TPH: TOTAL, MUN_DENSITY_LEVEL: TOTAL, AGE: TOTAL })
    const privations = await melodi('DS_SRCV_PMS', { GEO: FRANCE, AGE: 'Y_GE16', PCS: '_Z', HLTH_GALI: TOTAL, SEX: TOTAL, TSH: TOTAL, HLTH_SPH: TOTAL, TPH: TOTAL, EDUC: TOTAL, EMPSTA_ENQ: TOTAL, QUANTILE_NIVVIE: TOTAL })
    const coefficients = await melodi('DS_COEFF_EURO_FRANC', {})
    const [retraites, entrees] = await lourds
    return { questions: construireSolidarite(pauvrete, niveaux, privations, retraites, coefficients, entrees) }
  },
}
