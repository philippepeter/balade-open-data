import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { melodi, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, jeuInsee, parPeriode } from '../organismes.ts'
import { arrondir, maximum } from '../phrases.ts'

const DUREE_HAUSSES = 10
const DUREE_CENT_EUROS = 20
const ENSEMBLE = '00'
const FRANCE = { GEO: 'FRANCE-F' }

const CATEGORIES: Record<string, string> = {
  '01': 'Alimentation', '02': 'Alcool et tabac', '03': 'Vêtements et chaussures', '04': 'Logement, eau et énergie', '05': 'Meubles et entretien',
  '06': 'Santé', '07': 'Transports', '08': 'Téléphone et informatique', '09': 'Loisirs, sport et culture', 10: 'Enseignement',
  11: 'Restaurants et hôtels', 12: 'Banque et assurance', 13: 'Soins et services divers',
}

const IPC = jeuInsee('DS_IPC_PRINC', 'indice des prix à la consommation')
const COEFFICIENTS = jeuInsee('DS_COEFF_EURO_FRANC', "pouvoir d'achat de l'euro et du franc")

/** Hausse de l'ensemble des prix sur un an, mois par mois. Sert aussi au thème Épargne. */
export const lireInflation = (observations: Observation[]) => parPeriode(choisir(observations, FRANCE), 'inflation')
export const telechargerInflation = () =>
  melodi('DS_IPC_PRINC', { COICOP_2018: ENSEMBLE, IND_TYPE: 'YOY', GEO: 'F', TPH_CPI: '_T', FREQ: 'M', SEASONAL_ADJUST: 'N' })

const signe = (v: number) => (v > 0 ? '+' : '') + nombre(v, '%', 1)

export function construirePrix(indices: Observation[], coefficients: Observation[], mensuel: Observation[]): Question[] {
  const commun = { theme: 'prix' as const }

  const france = choisir(indices, FRANCE)
  const ensemble = parPeriode(choisir(france, { COICOP_2018: ENSEMBLE }), 'ensemble des prix')
  const fin = ensemble.at(-1)!.x
  const debut = String(Number(fin) - DUREE_HAUSSES)
  const hausse = (code: string) => {
    const prix = new Map(choisir(france, { COICOP_2018: code }).map((o) => [o.dims.TIME_PERIOD, o.y]))
    const [avant, apres] = [prix.get(debut), prix.get(fin)]
    return avant && apres ? arrondir(100 * (apres / avant - 1), 1) : null
  }
  const moyenne = hausse(ENSEMBLE)
  if (moyenne === null) throw new Error(`indice des prix absent en ${debut} ou ${fin}`)
  const hausses = Object.entries(CATEGORIES)
    .map(([code, x]) => ({ x, y: hausse(code) }))
    .filter((p): p is { x: string; y: number } => p.y !== null)
    .sort((a, b) => b.y - a.y)
  const [forte, faible] = [hausses[0]!, hausses.at(-1)!]
  const contraste = faible.y < 0
    ? `À l'inverse, la catégorie « ${faible.x.toLowerCase()} » coûte ${nombre(-faible.y, '%', 1)} de moins.`
    : `La plus faible : ${faible.x.toLowerCase()} (${signe(faible.y)}).`

  const annuels = parPeriode(coefficients, "pouvoir d'achat de l'euro")
  const reference = annuels.at(-1)!
  const depuis = String(Number(reference.x) - DUREE_CENT_EUROS)
  const cent = annuels.filter((p) => p.x >= depuis).map((p) => ({ x: p.x, y: arrondir((100 * reference.y) / p.y, 2) }))
  if (cent[0]!.x !== depuis) throw new Error(`pouvoir d'achat absent en ${depuis}`)

  const inflation = lireInflation(mensuel)
  const mois = inflation.at(-1)!
  const record = maximum(inflation)
  const tendance = mois.y === 0 ? "n'ont pas bougé" : `ont ${mois.y > 0 ? 'augmenté' : 'baissé'} de ${nombre(Math.abs(mois.y), '%', 1)}`

  return [
    {
      ...commun,
      id: 'prix-hausses',
      titre: "Qu'est-ce qui a le plus augmenté en dix ans ?",
      retenir: `Entre ${debut} et ${fin}, les prix ont augmenté de ${nombre(moyenne, '%', 1)} en moyenne. La plus forte hausse : ${forte.x.toLowerCase()} (${signe(forte.y)}). ${contraste}`,
      graphique: { type: 'barres', unite: '%', axeX: 'Catégorie', decimales: 1 },
      points: hausses,
      source: IPC,
      periode: { debut, fin },
      limite: 'Moyennes nationales, à qualité égale : un téléphone plus puissant vendu au même prix compte comme une baisse.',
    },
    {
      ...commun,
      id: 'prix-cent-euros',
      titre: "Que valent 100 € d'il y a 20 ans ?",
      retenir: `Il faut ${nombre(cent[0]!.y, '€')} en ${reference.x} pour acheter ce que 100 € achetaient en ${depuis}.`,
      graphique: { type: 'courbe', unite: '€', axeX: 'Année' },
      points: cent,
      source: COEFFICIENTS,
      periode: { debut: depuis, fin: reference.x },
      limite: `Pour chaque année, la somme à dépenser en ${reference.x} pour acheter autant qu'avec 100 € cette année-là.`,
    },
    {
      ...commun,
      id: 'prix-inflation',
      titre: 'Les prix montent-ils encore vite ?',
      retenir: `En ${lirePeriode(mois.x)}, les prix ${tendance} en un an. Le record depuis ${inflation[0]!.x.slice(0, 4)} est de ${nombre(record.y, '%', 1)} en ${lirePeriode(record.x)}.`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Mois', decimales: 1 },
      points: inflation,
      source: IPC,
      periode: { debut: inflation[0]!.x, fin: mois.x },
      limite: "Quand cette courbe baisse sans passer sous zéro, les prix continuent d'augmenter, mais moins vite.",
    },
  ]
}

export const prix: Collecteur = {
  nom: 'prix',
  async collecter() {
    const indices = await melodi('DS_IPC_PRINC', {
      FREQ: 'A', IND_TYPE: 'IX', IDX_TYPE: 'CPI', GEO: 'F', TPH_CPI: '_T', SEASONAL_ADJUST: 'N',
      COICOP_2018: [ENSEMBLE, ...Object.keys(CATEGORIES)],
    })
    const coefficients = await melodi('DS_COEFF_EURO_FRANC', {})
    return { questions: construirePrix(indices, coefficients, await telechargerInflation()) }
  },
}
