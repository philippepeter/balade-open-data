import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { melodi, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, jeuInsee, parPeriode, parSecteur, SECTEURS } from '../organismes.ts'
import { arrondir, liste, minimum } from '../phrases.ts'

const PIB = jeuInsee('DD_CNA_AGREGATS', 'comptes nationaux annuels')
const BRANCHES = jeuInsee('DD_CNA_BRANCHES', 'comptes nationaux annuels par branche')

export function construireCroissance(pib: Observation[], variations: Observation[], secteurs: Observation[]): Question[] {
  const commun = { theme: 'croissance' as const }

  const richesse = parPeriode(pib, 'PIB par habitant')
  const [premiere, avant, derniere] = [richesse[0]!, richesse.at(-2)!, richesse.at(-1)!]
  const surUnAn = 100 * (derniere.y / avant.y - 1)
  const base = pib.find((o) => o.dims.REF_YEAR_PRICE)?.dims.REF_YEAR_PRICE
  if (!base) throw new Error('PIB par habitant : année des prix inconnue')

  const annees = parPeriode(variations, 'croissance').map((p) => ({ x: p.x, y: arrondir(p.y, 1) }))
  const reculs = annees.filter((p) => p.y < 0)
  const pire = minimum(annees)
  const phraseReculs = reculs.length
    ? `Depuis ${annees[0]!.x}, l'activité a connu ${reculs.length} ${reculs.length > 1 ? 'reculs' : 'recul'} : en ${liste(reculs.map((p) => p.x))}. Le plus fort : ${nombre(pire.y, '%', 1)} en ${pire.x}.`
    : `Depuis ${annees[0]!.x}, l'activité n'a jamais reculé sur une année entière. La plus faible hausse : ${nombre(pire.y, '%', 1)} en ${pire.x}.`

  const annee = parPeriodeMax(secteurs)
  const valeurs = parSecteur(choisir(secteurs, { TIME_PERIOD: annee }), Object.keys(SECTEURS))
  const total = valeurs.reduce((s, p) => s + p.y, 0)
  const parts = valeurs.map((p) => ({ x: p.x, y: arrondir((100 * p.y) / total, 1) }))

  return [
    {
      ...commun,
      id: 'croissance-richesse',
      titre: "La France s'enrichit-elle ?",
      retenir: `En ${derniere.x}, la France a produit ${nombre(derniere.y, '€')} par habitant, ${nombre(derniere.y / premiere.y, undefined, 1)} fois plus qu'en ${premiere.x}, hausse des prix déduite. Sur la dernière année, c'est ${nombre(Math.abs(surUnAn), '%', 1)} de ${surUnAn < 0 ? 'moins' : 'plus'}.`,
      graphique: { type: 'courbe', unite: '€', axeX: 'Année' },
      points: richesse.map((p) => ({ x: p.x, y: arrondir(p.y) })),
      source: PIB,
      periode: { debut: premiere.x, fin: derniere.x },
      limite: `Produit intérieur brut par habitant, en euros de ${base}. C'est une moyenne : elle ne dit pas comment cette richesse est partagée. Les trois dernières années peuvent encore être révisées.`,
    },
    {
      ...commun,
      id: 'croissance-annees',
      titre: "Quelles années l'activité a-t-elle reculé ?",
      retenir: phraseReculs,
      graphique: { type: 'barres', unite: '%', axeX: 'Année', decimales: 1 },
      points: annees,
      source: PIB,
      periode: { debut: annees[0]!.x, fin: annees.at(-1)!.x },
      limite: 'Variation du produit intérieur brut sur un an, hausse des prix déduite.',
    },
    {
      ...commun,
      id: 'croissance-secteurs',
      titre: "Quels secteurs portent l'activité ?",
      retenir: `En ${annee}, le premier secteur est « ${parts[0]!.x.toLowerCase()} », avec ${nombre(parts[0]!.y, '%', 1)} de la richesse produite. Viennent ensuite « ${parts[1]!.x.toLowerCase()} » (${nombre(parts[1]!.y, '%', 1)}) et « ${parts[2]!.x.toLowerCase()} » (${nombre(parts[2]!.y, '%', 1)}).`,
      graphique: { type: 'barres', unite: '%', axeX: 'Secteur', decimales: 1 },
      points: parts,
      source: BRANCHES,
      periode: { debut: annee, fin: annee },
      limite: "Part de chaque secteur dans la valeur ajoutée. L'immobilier comprend les loyers que les propriétaires économisent en habitant chez eux.",
    },
  ]
}

/** L'année la plus récente présente dans le jeu. */
function parPeriodeMax(observations: Observation[]): string {
  const annees = observations.filter((o) => o.y !== null).map((o) => o.dims.TIME_PERIOD!)
  if (!annees.length) throw new Error('secteurs : aucune valeur')
  return annees.reduce((a, b) => (b > a ? b : a))
}

export const croissance: Collecteur = {
  nom: 'croissance',
  async collecter() {
    const pib = await melodi('DD_CNA_AGREGATS', { STO: '_PIB_HABITANT', PRICES: 'L', TRANSFORMATION: 'N' })
    const variations = await melodi('DD_CNA_AGREGATS', { STO: 'B1GQ', PRICES: 'L', TRANSFORMATION: 'GY' })
    const secteurs = await melodi('DD_CNA_BRANCHES', { STO: 'B1G', PRICES: 'V', TRANSFORMATION: 'N', COUNTERPART_AREA: 'W2', ACTIVITY: Object.keys(SECTEURS) })
    return { questions: construireCroissance(pib, variations, secteurs) }
  },
}
