import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { choisirFichier, lireIrcom, type Impot } from '../ircom.ts'
import { bdm, eurostat, serie, type Observation, type SerieBdm } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { choisir, exigerDepartements, nomDepartement, serieInsee, jeuEurostat } from '../organismes.ts'
import { arrondir, extremes, maximum, pleins } from '../phrases.ts'

const DETTE = '010777608'
/** La même, en milliards d'euros. */
const MONTANT = '010777616'
const RANGS = 5
const IRCOM = '536998cba3a729239d20505e'

const DOMAINES: Record<string, string> = {
  GF01: 'Administration et dette', GF02: 'Défense', GF03: 'Police, justice, pompiers', GF04: 'Économie et transports', GF05: 'Environnement',
  GF06: 'Logement et équipements', GF07: 'Santé', GF08: 'Loisirs, sport et culture', GF09: 'Enseignement', GF10: 'Protection sociale',
}
/** Précisions utiles dans une phrase. */
const DANS_LA_PHRASE: Record<string, string> = {
  'Protection sociale': 'la protection sociale (retraites, famille, chômage…)',
  Santé: 'la santé',
}

export function construireArgentPublic(dette: SerieBdm, montant: SerieBdm, depenses: Observation[], impots: Impot[], anneeImpots: number): Question[] {
  const commun = { theme: 'argent-public' as const }

  const trimestres = pleins(dette.points)
  const [premier, dernier, record] = [trimestres[0]!, trimestres.at(-1)!, maximum(trimestres)]
  const euros = montant.points.find((p) => p.x === dernier.x)?.y
  if (!euros) throw new Error(`dette : montant absent au ${dernier.x}`)
  const situer = record.x === dernier.x ? "C'est le niveau le plus haut de la série." : `Le plus haut : ${nombre(record.y, '%', 1)} au ${lirePeriode(record.x)}.`

  const codes = Object.keys(DOMAINES)
  const annees = [...new Set(depenses.map((o) => o.dims.time!))].sort()
  const parAnnee = (time: string) => choisir(depenses, { time }).filter((o) => o.y !== null && codes.includes(o.dims.cofog99!))
  const annee = annees.findLast((a) => parAnnee(a).length === codes.length)
  if (!annee) throw new Error('dépenses publiques : aucune année complète')
  const parts = parAnnee(annee).map((o) => ({ x: DOMAINES[o.dims.cofog99!]!, y: o.y! })).sort((a, b) => b.y - a.y)
  const citer = (p: { x: string; y: number }) => `${nombre(p.y, '€', 1)} vont à ${DANS_LA_PHRASE[p.x] ?? `« ${p.x.toLowerCase()} »`}`

  const moyennes = impots.flatMap((d) => {
    const x = nomDepartement(d.code)
    return x ? [{ x, y: arrondir((1000 * d.impot) / d.foyers) }] : []
  })
  exigerDepartements(moyennes.map((d) => d.x), 'impôt sur le revenu')
  const classement = extremes(moyennes, RANGS)
  const [haut, bas] = [classement[0]!, classement.at(-1)!]
  const total = (champ: 'foyers' | 'imposes') => impots.reduce((s, d) => s + d[champ], 0)

  return [
    {
      ...commun,
      id: 'argent-public-dette',
      titre: 'Comment a évolué la dette ?',
      retenir: `Au ${lirePeriode(dernier.x)}, la dette publique atteint ${nombre(euros, 'milliards')} d'euros, soit ${nombre(dernier.y, '%', 1)} de la richesse produite en un an, contre ${nombre(premier.y, '%', 1)} fin ${premier.x.slice(0, 4)}. ${situer}`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Trimestre', decimales: 1 },
      points: trimestres,
      source: serieInsee(DETTE, 'dette trimestrielle des administrations publiques'),
      periode: { debut: premier.x, fin: dernier.x },
      limite: "Dette de l'État, des collectivités et de la Sécurité sociale, en part du produit intérieur brut. Son niveau ne dit pas à lui seul si elle est soutenable : cela dépend aussi des taux d'intérêt et de la croissance.",
    },
    {
      ...commun,
      id: 'argent-public-depenses',
      titre: "À quoi sert l'argent public ?",
      retenir: `En ${annee}, sur 100 € dépensés, ${citer(parts[0]!)} et ${citer(parts[1]!)}.`,
      graphique: { type: 'barres', unite: '%', axeX: 'Domaine', decimales: 1 },
      points: parts,
      source: jeuEurostat('gov_10a_exp', 'dépenses des administrations publiques par fonction'),
      periode: { debut: annee, fin: annee },
      limite: "Dépenses de l'État, des collectivités et de la Sécurité sociale. Les intérêts de la dette sont comptés avec l'administration.",
    },
    {
      ...commun,
      id: 'argent-public-impot',
      titre: "Où paie-t-on l'impôt sur le revenu ?",
      retenir: `Sur les revenus de ${anneeImpots}, l'impôt moyen va de ${nombre(bas.y, '€')} par foyer (${bas.x}) à ${nombre(haut.y, '€')} (${haut.x}). En France, ${nombre((100 * total('imposes')) / total('foyers'), '%')} des foyers paient cet impôt.`,
      graphique: { type: 'barres', unite: '€', axeX: 'Département', coupure: RANGS },
      points: classement,
      source: { nom: "DGFiP, impôt sur le revenu par collectivité territoriale", url: 'https://www.data.gouv.fr/datasets/limpot-sur-le-revenu-par-collectivite-territoriale-ircom', licence: 'Licence Ouverte 2.0' },
      periode: { debut: String(anneeImpots), fin: String(anneeImpots) },
      limite: "Impôt moyen par foyer fiscal, imposé ou non. Un foyer fiscal n'est pas un ménage : un couple ni marié ni pacsé en compte deux.",
    },
  ]
}

export const argentPublic: Collecteur = {
  nom: 'argent-public',
  async collecter() {
    const series = await bdm(`SERIES_BDM/${DETTE}+${MONTANT}`)
    const [dette, montant] = [serie(series, DETTE), serie(series, MONTANT)]
    const depenses = await eurostat('statistics', 'gov_10a_exp', { geo: 'FR', sector: 'S13', na_item: 'TE', unit: 'PC_TOT', cofog99: Object.keys(DOMAINES), lastTimePeriod: '4' })
    const { annee, url } = choisirFichier(await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${IRCOM}/`)).json())
    const zip = Buffer.from(await (await telecharger(url, { delai: 120_000 })).arrayBuffer())
    return { questions: construireArgentPublic(dette, montant, depenses, lireIrcom(zip), annee) }
  },
}
