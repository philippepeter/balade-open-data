import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question, Source } from '../../src/modele.ts'
import { bdm, melodi, serie, type Observation, type SerieBdm } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, exigerDepartements, jeuInsee, nomDepartement, parPeriode, serieInsee } from '../organismes.ts'
import { arrondir, extremes, maximum, pleins } from '../phrases.ts'

const CHOMAGE = '011818543'
const RANGS = 5
/** Pas de taux de chômage localisé à Mayotte. */
const MAYOTTE = '976'
const STATUTS: Record<string, string> = { 1: 'Public, État', 2: 'Public, collectivités', 3: 'Public, hôpitaux' }

const LOCALISES: Source = { nom: 'Insee, taux de chômage localisés', url: 'https://www.insee.fr/fr/statistiques/2012804', licence: 'Licence Ouverte 2.0' }
const PRIVE = jeuInsee('DS_DERA_PRIVE_SERIES_LONGUES', 'salaires dans le secteur privé')

export function construireEmploi(chomage: SerieBdm, zones: SerieBdm[], prive: Observation[], publique: Observation[], coefficients: Observation[]): Question[] {
  const commun = { theme: 'emploi' as const }

  const taux = pleins(chomage.points)
  const dernier = taux.at(-1)!
  const unAnAvant = taux.find((p) => p.x === `${Number(dernier.x.slice(0, 4)) - 1}${dernier.x.slice(4)}`)
  const record = maximum(taux)

  const locales = zones.filter((z) => z.zone.startsWith('D'))
  const trimestre = locales.flatMap((z) => z.points.map((p) => p.x)).reduce((a, b) => (b > a ? b : a), '')
  const departements = locales.flatMap((z) => {
    const x = nomDepartement(z.zone.slice(1))
    const y = z.points.find((p) => p.x === trimestre)?.y ?? null
    return x && y !== null ? [{ x, y }] : []
  })
  exigerDepartements(departements.map((d) => d.x), 'chômage', [MAYOTTE])
  const avecMayotte = departements.some((d) => d.x === nomDepartement(MAYOTTE))
  const classement = extremes(departements, RANGS)
  const [haut, bas] = [classement[0]!, classement.at(-1)!]

  const ensemblePrive = parPeriode(choisir(prive, { SEX: '_T' }), 'salaires du privé')
  const parStatut = Object.entries(STATUTS).map(([code, x]) => ({ x, serie: parPeriode(choisir(publique, { PUBLIC_LEGAL_FORM: code }), x) }))
  const annee = [ensemblePrive, ...parStatut.map((s) => s.serie)].map((s) => s.at(-1)!.x).reduce((a, b) => (b < a ? b : a))
  // Chaque jeu est en euros de sa dernière année : on les ramène à l'année citée.
  const pouvoir = new Map(parPeriode(coefficients, "pouvoir d'achat de l'euro").map((p) => [p.x, p.y]))
  const ramener = (s: { x: string; y: number }[], nom: string) => {
    const [montant, de, vers] = [s.find((p) => p.x === annee)?.y, pouvoir.get(s.at(-1)!.x), pouvoir.get(annee)]
    if (!montant || !de || !vers) throw new Error(`${nom} : salaire ou prix absent en ${annee}`)
    return arrondir((montant * vers) / de)
  }
  const salaires = [{ x: 'Secteur privé', y: ramener(ensemblePrive, 'privé') }, ...parStatut.map((s) => ({ x: s.x, y: ramener(s.serie, s.x) }))].sort((a, b) => b.y - a.y)

  const [femmes, hommes] = [parPeriode(choisir(prive, { SEX: 'F' }), 'femmes'), parPeriode(choisir(prive, { SEX: 'M' }), 'hommes')]
  const parAnnee = femmes.flatMap((f) => {
    const h = hommes.find((p) => p.x === f.x)
    return h ? [{ x: f.x, f: f.y, h: h.y }] : []
  })
  const ecart = (p: { f: number; h: number }) => 100 * (1 - p.f / p.h)
  const lireEcart = (e: number) => `${nombre(Math.abs(e), '%', 1)} de ${e < 0 ? 'plus' : 'moins'}`
  const [debut, fin] = [parAnnee[0]!, parAnnee.at(-1)!]

  return [
    {
      ...commun,
      id: 'emploi-chomage',
      titre: 'Comment évolue le chômage ?',
      retenir: `Au ${lirePeriode(dernier.x)}, ${nombre(dernier.y, '%', 1)} des actifs sont au chômage${unAnAvant ? `, contre ${nombre(unAnAvant.y, '%', 1)} un an plus tôt` : ''}. Le niveau le plus haut depuis ${taux[0]!.x.slice(0, 4)} : ${nombre(record.y, '%', 1)} au ${lirePeriode(record.x)}.`,
      graphique: { type: 'courbe', unite: '%', axeX: 'Trimestre', decimales: 1 },
      points: taux,
      source: serieInsee(CHOMAGE, 'enquête Emploi'),
      periode: { debut: taux[0]!.x, fin: dernier.x },
      limite: "Part des actifs sans emploi, disponibles et qui en cherchent un, au sens du Bureau international du travail. Ce n'est pas le nombre d'inscrits à France Travail.",
    },
    {
      ...commun,
      id: 'emploi-departements',
      titre: 'Où le chômage est-il le plus fort ?',
      retenir: `Au ${lirePeriode(trimestre)}, le taux de chômage va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '%', axeX: 'Département', coupure: RANGS, decimales: 1 },
      points: classement,
      source: LOCALISES,
      periode: { debut: trimestre, fin: trimestre },
      limite: `Les ${RANGS} taux les plus hauts et les ${RANGS} plus bas.${avecMayotte ? '' : " Mayotte n'est pas couverte par cette source."}`,
    },
    {
      ...commun,
      id: 'emploi-salaires',
      titre: 'Combien gagne-t-on dans le privé et le public ?',
      retenir: `En ${annee}, le salaire net moyen était de ${nombre(salaires.find((s) => s.x === 'Secteur privé')!.y, '€')} par mois dans le privé. Dans le public, il allait de ${nombre(Math.min(...salaires.filter((s) => s.x !== 'Secteur privé').map((s) => s.y)), '€')} à ${nombre(Math.max(...salaires.filter((s) => s.x !== 'Secteur privé').map((s) => s.y)), '€')} selon l'employeur.`,
      graphique: { type: 'barres', unite: '€', axeX: 'Statut' },
      points: salaires,
      source: PRIVE,
      autreSource: jeuInsee('DS_DERA_PUBLIC_SERIES_LONGUES', 'salaires dans la fonction publique'),
      periode: { debut: annee, fin: annee },
      limite: `Salaires nets en équivalent temps plein, en euros de ${annee}. Les métiers, les âges et les diplômes diffèrent : ce n'est pas une comparaison à poste égal.`,
    },
    {
      ...commun,
      id: 'emploi-femmes-hommes',
      titre: 'Les femmes gagnent-elles autant que les hommes ?',
      retenir: `Dans le privé, en ${fin.x}, les femmes gagnent en moyenne ${lireEcart(ecart(fin))} que les hommes, à temps de travail égal. En ${debut.x}, c'était ${lireEcart(ecart(debut))}.`,
      graphique: { type: 'courbe', unite: '€', axeX: 'Année' },
      points: parAnnee.flatMap((p) => [{ x: p.x, y: p.f, serie: 'Femmes' }, { x: p.x, y: p.h, serie: 'Hommes' }]),
      source: PRIVE,
      periode: { debut: debut.x, fin: fin.x },
      limite: `Salaire net moyen par mois en équivalent temps plein, en euros de ${ensemblePrive.at(-1)!.x}. Les femmes et les hommes n'occupent pas les mêmes postes : à poste comparable, l'écart est plus faible.`,
    },
  ]
}

const SALAIRES = { DERA_MEASURE: 'SALAIRE_NET_EQTP_MENSUEL_MOYEN_EUROS_CONSTANTS', AGE: '_T', QUANTILE: '_T' }

export const emploi: Collecteur = {
  nom: 'emploi',
  async collecter() {
    const chomage = serie(await bdm(`SERIES_BDM/${CHOMAGE}`), CHOMAGE)
    const zones = [...(await bdm('TAUX-CHOMAGE?lastNObservations=1')).values()]
    const prive = await melodi('DS_DERA_PRIVE_SERIES_LONGUES', { ...SALAIRES, PCS_ESE: '_T', ACTIVITY: '_T', NUMBER_EMPL: '_T', WKTIME: '_T' })
    const publique = await melodi('DS_DERA_PUBLIC_SERIES_LONGUES', { ...SALAIRES, SEX: '_T', CIVILSERVANT_STATUS: '_T' })
    return { questions: construireEmploi(chomage, zones, prive, publique, await melodi('DS_COEFF_EURO_FRANC', {})) }
  },
}
