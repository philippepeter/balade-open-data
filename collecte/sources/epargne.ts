import { lirePeriode, nombre } from '../../src/format.ts'
import type { Point, Question, Source } from '../../src/modele.ts'
import { bce, melodi, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { jeuInsee, parPeriode } from '../organismes.ts'
import { arrondir, evolution, maximum, minimum, pleins } from '../phrases.ts'
import { lireInflation, telechargerInflation } from './prix.ts'

const LOGEMENT = 'MIR/M.FR.B.A2C.A.R.A.2250.EUR.N'
const LIVRETS = 'MIR/M.FR.B.L23.D.R.A.2250.EUR.N'
const RECORD_DEPUIS = '2000'
const MOIS_COMPARES = 120

const banque = (cle: string): Source => ({
  nom: 'BCE, statistiques de taux (données Banque de France)',
  url: `https://data.ecb.europa.eu/data/datasets/MIR/${cle.replace('/', '.')}`,
  licence: 'réutilisation libre avec mention de la source',
})

export function construireEpargne(logement: Point[], livrets: Point[], inflation: Point[], taux: Observation[]): Question[] {
  const commun = { theme: 'epargne' as const }

  const credits = pleins(logement)
  const credit = credits.at(-1)!
  const [creditBas, creditHaut] = [minimum(credits), maximum(credits)]

  const epargne = parPeriode(taux, "taux d'épargne").map((p) => ({ x: p.x, y: arrondir(p.y, 1) }))
  const [avant, annee] = [epargne.at(-2)!, epargne.at(-1)!]
  const record = maximum(epargne.filter((p) => p.x >= RECORD_DEPUIS))
  const sens = { hausse: `C'est plus qu'en ${avant.x}`, baisse: `C'est moins qu'en ${avant.x}`, stable: `C'est presque autant qu'en ${avant.x}` }[evolution(avant.y, annee.y)]

  const prix = new Map(pleins(inflation).map((p) => [p.x, p.y]))
  const mois = pleins(livrets).flatMap((l) => (prix.has(l.x) ? [{ x: l.x, livret: l.y, prix: prix.get(l.x)! }] : []))
  const dernier = mois.at(-1)
  if (!dernier) throw new Error('livrets et prix : aucun mois commun')
  const recents = mois.slice(-MOIS_COMPARES)
  const perdants = recents.filter((m) => m.livret < m.prix).length
  const verdict = dernier.livret === dernier.prix ? 'autant que' : dernier.livret < dernier.prix ? 'moins que' : 'plus que'
  const bilan = perdants
    ? `Les prix ont augmenté plus vite que les livrets pendant ${perdants} des ${recents.length} derniers mois.`
    : `Les prix n'ont augmenté plus vite que les livrets pendant aucun des ${recents.length} derniers mois.`

  return [
    {
      ...commun,
      id: 'epargne-taux-logement',
      titre: 'À quel taux emprunte-t-on pour un logement ?',
      retenir: `En ${lirePeriode(credit.x)}, le taux moyen est de ${nombre(credit.y, '%', 2)}. Depuis ${credits[0]!.x.slice(0, 4)}, il est allé de ${nombre(creditBas.y, '%', 2)} en ${lirePeriode(creditBas.x)} à ${nombre(creditHaut.y, '%', 2)} en ${lirePeriode(creditHaut.x)}.`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Mois', decimales: 2 },
      points: credits,
      source: banque(LOGEMENT),
      periode: { debut: credits[0]!.x, fin: credit.x },
      limite: 'Taux moyen des nouveaux crédits, renégociations comprises, hors assurance et frais.',
    },
    {
      ...commun,
      id: 'epargne-menages',
      titre: 'Combien les Français épargnent-ils ?',
      retenir: `En ${annee.x}, sur 100 € de revenu, les ménages ont mis ${nombre(annee.y, '€', 1)} de côté. ${sens} (${nombre(avant.y, '€', 1)}). Le record depuis ${RECORD_DEPUIS} : ${nombre(record.y, '€', 1)} en ${record.x}.`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Année', decimales: 1 },
      points: epargne,
      source: jeuInsee('DD_CNA_AGREGATS', 'comptes nationaux annuels'),
      periode: { debut: epargne[0]!.x, fin: annee.x },
      limite: "Part du revenu disponible qui n'est pas consommée. Elle comprend le remboursement du capital des emprunts pour un logement. C'est une moyenne : les ménages aisés épargnent bien plus.",
    },
    {
      ...commun,
      id: 'epargne-livrets',
      titre: 'Les livrets protègent-ils de la hausse des prix ?',
      retenir: `En ${lirePeriode(dernier.x)}, les livrets rapportent ${nombre(dernier.livret, '%', 2)}, ${verdict} la hausse des prix (${nombre(dernier.prix, '%', 1)} en un an). ${bilan}`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Mois', decimales: 2 },
      points: mois.flatMap((m) => [{ x: m.x, y: m.livret, serie: 'Livrets' }, { x: m.x, y: m.prix, serie: 'Hausse des prix' }]),
      source: { ...banque(LIVRETS), nom: "BCE, statistiques de taux (données Banque de France) et Insee, indice des prix" },
      periode: { debut: mois[0]!.x, fin: dernier.x },
      limite: 'Taux moyen des livrets à préavis de trois mois au plus, dont le Livret A.',
    },
  ]
}

export const epargne: Collecteur = {
  nom: 'epargne',
  async collecter() {
    const [logement, livrets] = [await bce(LOGEMENT), await bce(LIVRETS)]
    const taux = await melodi('DD_CNA_AGREGATS', { STO: '_TEM', TRANSFORMATION: 'N' })
    return { questions: construireEpargne(logement, livrets, lireInflation(await telechargerInflation()), taux) }
  },
}
