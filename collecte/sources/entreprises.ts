import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { bdm, melodi, serie, type Observation, type SerieBdm } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, derniereAnnee, exigerDepartements, jeuInsee, nomDepartement, parSecteur, POPULATION, serieInsee } from '../organismes.ts'
import { arrondir, extremes, maximum, minimum } from '../phrases.ts'

const FAILLITES = '001656164'
const RANGS = 5
const SECTEURS_MONTRES = 8
/** Ni l'agriculture, ni l'administration, ni les emplois à domicile ne figurent dans ce jeu. */
const SECTIONS = [...'BCDEFGHIJKLMNPQRS']
const TOTAL = '_T'
const FRANCE = 'FRANCE-F'

const CREATIONS = jeuInsee('DS_SIDE_CREA_DEP_REG_NAT', "créations d'entreprises")

export function construireEntreprises(creations: Observation[], population: Observation[], secteurs: Observation[], faillites: SerieBdm): Question[] {
  const commun = { theme: 'entreprises' as const }

  const annee = derniereAnnee(creations, "créations d'entreprises")
  const habitants = new Map(choisir(population, { TIME_PERIOD: annee }).map((o) => [o.dims.GEO!, o.y]))
  if (!habitants.size) throw new Error(`population absente en ${annee}`)
  const taux = new Map(
    choisir(creations, { TIME_PERIOD: annee, ACTIVITY: TOTAL }).flatMap((o) => {
      const n = habitants.get(o.dims.GEO!)
      return n && o.y !== null ? [[o.dims.GEO!, arrondir((10_000 * o.y) / n)] as const] : []
    }),
  )
  const france = taux.get(FRANCE)
  if (france === undefined) throw new Error(`créations absentes pour la France en ${annee}`)
  const departements = [...taux].flatMap(([geo, y]) => {
    const x = geo.startsWith('DEP-') ? nomDepartement(geo.slice(4)) : undefined
    return x ? [{ x, y }] : []
  })
  exigerDepartements(departements.map((d) => d.x), "créations d'entreprises")
  const classement = extremes(departements, RANGS)
  const [haut, bas] = [classement[0]!, classement.at(-1)!]

  const anneeSecteurs = derniereAnnee(secteurs, 'créations par secteur')
  const valeurs = parSecteur(choisir(secteurs, { TIME_PERIOD: anneeSecteurs }), SECTIONS)
  const total = valeurs.reduce((s, p) => s + p.y, 0)
  const part = (y: number) => arrondir((100 * y) / total, 1)
  const premiers = valeurs.slice(0, SECTEURS_MONTRES)
  const reste = valeurs.slice(SECTEURS_MONTRES).reduce((s, p) => s + p.y, 0)
  const parts = [...premiers.map((p) => ({ x: p.x, y: part(p.y) })), { x: 'Autres', y: part(reste) }]

  const trimestres = Map.groupBy(faillites.points.filter((p) => p.y !== null), (p) => p.x.slice(0, 4))
  const annuelles = [...trimestres].filter(([, t]) => t.length === 4).map(([x, t]) => ({ x, y: t.reduce((s, p) => s + p.y!, 0) }))
  if (!annuelles.length) throw new Error('faillites : aucune année complète')
  const derniere = annuelles.at(-1)!
  const [plusHaut, plusBas, depuis] = [maximum(annuelles), minimum(annuelles), annuelles[0]!.x]
  const situer = [
    ...(plusHaut.x === derniere.x ? [`C'est l'année la plus haute depuis ${depuis}`] : [`Le plus haut depuis ${depuis} : ${nombre(plusHaut.y)} en ${plusHaut.x}`]),
    ...(plusBas.x === derniere.x ? [`C'est l'année la plus basse depuis ${depuis}`] : [`Le plus bas : ${nombre(plusBas.y)} en ${plusBas.x}`]),
  ]

  return [
    {
      ...commun,
      id: 'entreprises-creations',
      titre: 'Où crée-t-on des entreprises ?',
      retenir: `En ${annee}, ${nombre(france)} entreprises ont été créées pour 10 000 habitants en France. Cela va de ${nombre(bas.y)} (${bas.x}) à ${nombre(haut.y)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Créations pour 10 000 habitants', axeX: 'Département', coupure: RANGS, decimales: 0 },
      points: classement,
      source: CREATIONS,
      autreSource: POPULATION,
      periode: { debut: annee, fin: annee },
      limite: 'Une entreprise est comptée là où est son siège, et beaucoup choisissent Paris. Les micro-entrepreneurs sont compris.',
    },
    {
      ...commun,
      id: 'entreprises-secteurs',
      titre: 'Dans quels métiers se lance-t-on ?',
      retenir: `En ${anneeSecteurs}, ${nombre(parts[0]!.y, '%', 1)} des créations concernent la catégorie « ${parts[0]!.x.toLowerCase()} ». Viennent ensuite « ${parts[1]!.x.toLowerCase()} » (${nombre(parts[1]!.y, '%', 1)}) et « ${parts[2]!.x.toLowerCase()} » (${nombre(parts[2]!.y, '%', 1)}).`,
      graphique: { type: 'barres', unite: '%', axeX: 'Secteur', decimales: 1 },
      points: parts,
      source: CREATIONS,
      periode: { debut: anneeSecteurs, fin: anneeSecteurs },
      limite: "Part des créations d'entreprises, micro-entrepreneurs compris. Les exploitations agricoles ne sont pas comptées.",
    },
    {
      ...commun,
      id: 'entreprises-faillites',
      titre: "Combien d'entreprises font faillite ?",
      retenir: `En ${derniere.x}, ${nombre(derniere.y)} entreprises ont fait faillite. ${situer.join('. ')}.`,
      graphique: { type: 'barres', unite: 'faillites', axeX: 'Année', decimales: 0 },
      points: annuelles,
      source: serieInsee(FAILLITES, "défaillances d'entreprises"),
      periode: { debut: depuis, fin: derniere.x },
      limite: "Redressements et liquidations judiciaires. Beaucoup d'entreprises ferment sans faillite. L'année en cours n'est pas montrée : elle n'est pas finie.",
    },
  ]
}

export const entreprises: Collecteur = {
  nom: 'entreprises',
  async collecter() {
    const creations = await melodi('DS_SIDE_CREA_DEP_REG_NAT', { SIDE_MEASURE: 'BURE', LEGAL_FORM: TOTAL, ACTIVITY: TOTAL })
    const annee = derniereAnnee(creations, "créations d'entreprises")
    const population = await melodi('DS_ESTIMATION_POPULATION', { EP_MEASURE: 'POP_JAN_1ST', SEX: TOTAL, AGE: TOTAL, TIME_PERIOD: annee })
    const secteurs = await melodi('DS_SIDE_CREA_DEP_REG_NAT', { SIDE_MEASURE: 'BURE', LEGAL_FORM: TOTAL, GEO: FRANCE })
    return { questions: construireEntreprises(creations, population, secteurs, serie(await bdm(`SERIES_BDM/${FAILLITES}`), FAILLITES)) }
  },
}
