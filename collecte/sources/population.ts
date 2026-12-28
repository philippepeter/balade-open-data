import { nombre } from '../../src/format.ts'
import type { Point, Question } from '../../src/modele.ts'
import type { Prenoms } from '../../src/prenoms.ts'
import { melodi, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { direProvisoire, exigerDepartements, jeuInsee, nomDepartement, parPeriode, POPULATION, provisoires } from '../organismes.ts'
import { compte, extremes, liste, maximum, minimum, pleins } from '../phrases.ts'
import { telechargerPrenoms } from '../prenoms.ts'

const COUPURE = 5
const SEXES = [['F', 'Filles'], ['M', 'Garçons']] as const

type Vedette = Point & { y: number; nom: string }

/** Le prénom le plus donné de chaque décennie, pour les filles puis pour les garçons. */
function parDecennie({ debut, fin, noms }: Prenoms): Vedette[] {
  const decennies = Array.from({ length: Math.floor(fin / 10) - Math.floor(debut / 10) + 1 }, (_, i) => 10 * (Math.floor(debut / 10) + i))
  return decennies.flatMap((d) =>
    SEXES.map(([sexe, serie]) => {
      const totaux = Object.entries(noms).map(([nom, suites]) => ({
        nom,
        y: (suites[sexe] ?? []).reduce((s, [depart, valeurs]) => s + valeurs.reduce((t, v, i) => (depart + i >= d && depart + i < d + 10 ? t + v : t), 0), 0),
      }))
      return { x: d + 9 > fin ? `Depuis ${d}` : `Années ${d}`, ...maximum(totaux), serie }
    }),
  )
}

/** Depuis quand le signe actuel dure : la phrase vaut dans les deux sens. */
function anciennete(soldes: { x: string; y: number }[]): string {
  const signe = Math.sign(soldes.at(-1)!.y)
  const memes = soldes.filter((s) => Math.sign(s.y) === signe)
  const rupture = soldes.findLastIndex((s) => Math.sign(s.y) !== signe)
  if (rupture < 0) return `C'est le cas chaque année depuis ${soldes[0]!.x}.`
  if (memes.length === 1) return `C'est la première fois depuis le début de la série, en ${soldes[0]!.x}.`
  if (rupture < soldes.length - 2) return `C'est le cas depuis ${soldes[rupture + 1]!.x}.`
  return `Cela n'était pas arrivé depuis ${memes.at(-2)!.x}.`
}

export function construirePopulation(prenoms: Prenoms, naissances: Observation[], deces: Observation[], evolutions: Observation[], meres: Observation[]): Question[] {
  const commun = { theme: 'population' as const }
  const vedettes = parDecennie(prenoms)
  const [avantF, avantM] = vedettes.slice(0, 2) as [Vedette, Vedette]
  const [apresF, apresM] = vedettes.slice(-2) as [Vedette, Vedette]

  const [nes, morts] = [parPeriode(naissances, 'naissances'), parPeriode(deces, 'décès')]
  if (nes.map((p) => p.x).join() !== morts.map((p) => p.x).join()) throw new Error('naissances et décès ne couvrent pas les mêmes années')
  const soldes = nes.map((n, i) => ({ x: n.x, y: n.y - morts[i]!.y }))
  const [ne, mort, solde] = [nes.at(-1)!, morts.at(-1)!, soldes.at(-1)!]
  const ecart = nombre(Math.abs(solde.y))

  const periode = maximum(evolutions.map((o) => ({ y: Number(o.dims.REF_PERIOD!.slice(-4)), ref: o.dims.REF_PERIOD! }))).ref
  const [debut, fin] = periode.split('T') as [string, string]
  const departements = pleins(evolutions.filter((o) => o.dims.REF_PERIOD === periode).flatMap((o) => {
    const x = nomDepartement(o.dims.GEO!.replace('DEP-', ''))
    return x ? [{ x, y: o.y }] : []
  }))
  exigerDepartements(departements.map((d) => d.x), 'population')
  const [haut, bas] = [maximum(departements), minimum(departements)]
  const bilan = [['augmenté', 1], ['baissé', -1], ['stagné', 0]]
    .map(([verbe, signe]) => ({ verbe, n: departements.filter((d) => Math.sign(d.y) === signe).length }))
    .filter(({ n }) => n > 0)
    .map(({ verbe, n }, i) => `${verbe} dans ${i === 0 ? compte(n, 'département') : n}`)

  const ages = parPeriode(meres, 'âge des mères')
  const [premier, dernier, jeune] = [ages[0]!, ages.at(-1)!, minimum(ages)]

  return [
    {
      ...commun,
      id: 'population-prenoms',
      titre: 'Quels prénoms ont marqué chaque époque ?',
      retenir: `Dans les ${avantF.x.toLowerCase()}, les prénoms les plus donnés étaient ${avantF.nom} et ${avantM.nom}. ${apresF.x.replace(/^A/, 'Dans les a')}, ce sont ${apresF.nom} et ${apresM.nom} : ${liste([nombre(apresF.y), nombre(apresM.y)])} naissances.`,
      graphique: { type: 'barres', unite: '', mesure: 'Naissances avec le prénom le plus donné', axeX: 'Décennie', decimales: 0 },
      points: vedettes,
      source: jeuInsee('DS_PRENOM', 'fichier des prénoms'),
      periode: { debut: String(prenoms.debut), fin: String(prenoms.fin) },
      limite: `Bébés nés en France, premier prénom seulement. La dernière décennie s'arrête en ${prenoms.fin}. Les écritures avec et sans accent, comme Léa et Lea, sont réunies. Avant 1946, le fichier ne compte pas tous les bébés : les premières barres sont trop courtes.`,
    },
    {
      ...commun,
      id: 'population-naissances',
      titre: "Naît-on encore plus qu'on ne meurt ?",
      retenir: `En ${ne.x}, la France a enregistré ${nombre(ne.y)} naissances et ${nombre(mort.y)} décès, soit ${ecart} ${solde.y < 0 ? 'décès de plus que de naissances' : 'naissances de plus que de décès'}. ${anciennete(soldes)}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Nombre par an', axeX: 'Année', decimales: 0 },
      points: nes.flatMap((n, i) => [{ ...n, serie: 'Naissances' }, { ...morts[i]!, serie: 'Décès' }]),
      source: jeuInsee('DS_NAISSANCES_FECONDITE_SERIES', 'naissances et fécondité'),
      autreSource: jeuInsee('DS_DECES_MORTALITE_SERIES', 'décès et mortalité'),
      periode: { debut: nes[0]!.x, fin: ne.x },
      limite: `Mayotte est comptée depuis 2014. La population peut augmenter même quand il y a plus de décès, si plus de gens arrivent en France qu'il n'en part.${direProvisoire(provisoires([...naissances, ...deces]))}`,
    },
    {
      ...commun,
      id: 'population-departements',
      titre: 'Où la population augmente-t-elle ?',
      retenir: `De ${debut} à ${fin}, la population a ${liste(bilan)}. Cela va de ${nombre(bas.y, '%', 1)} par an (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '%', mesure: 'Évolution moyenne par an', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: extremes(departements, COUPURE),
      source: POPULATION,
      periode: { debut, fin },
      limite: `Les ${COUPURE} plus fortes évolutions et les ${COUPURE} plus faibles. Elles tiennent compte des naissances, des décès et des déménagements. « Stagné » : moins de 0,05 % d'écart par an.${evolutions.some((o) => o.dims.REF_PERIOD === periode && o.dims.OBS_STATUS_FR === 'PROV') ? ` La population de ${fin} est provisoire.` : ''}`,
    },
    {
      ...commun,
      id: 'population-meres',
      titre: 'À quel âge a-t-on des enfants ?',
      retenir: `En ${dernier.x}, les mères avaient en moyenne ${nombre(dernier.y, 'ans', 1)} à la naissance de leur enfant. C'était ${nombre(premier.y, 'ans', 1)} en ${premier.x}, et l'âge le plus bas a été de ${nombre(jeune.y, 'ans', 1)} en ${jeune.x}.`,
      graphique: { type: 'courbe', unite: 'ans', axeX: 'Année', decimales: 1 },
      points: ages,
      source: jeuInsee('DS_NAISSANCES_FECONDITE_SERIES', 'naissances et fécondité'),
      periode: { debut: premier.x, fin: dernier.x },
      limite: `Toutes les naissances comptent, pas seulement la première : l'âge était élevé autrefois parce que les familles étaient plus nombreuses. France métropolitaine.${direProvisoire(provisoires(meres))}`,
    },
  ]
}

export const population: Collecteur = {
  nom: 'population',
  async collecter() {
    const annuel = { FREQ: 'A' }
    const prenoms = await telechargerPrenoms()
    const naissances = await melodi('DS_NAISSANCES_FECONDITE_SERIES', { ...annuel, GEO: 'FRANCE-F', EC_MEASURE: 'LVB_PLACE_REG' })
    const deces = await melodi('DS_DECES_MORTALITE_SERIES', { ...annuel, GEO: 'FRANCE-F', EC_MEASURE: 'DTH_PLACE_REG', SEX: '_T', AGE: '_T' })
    const evolutions = await melodi('DS_ESTIMATION_POPULATION', { GEO: 'DEP', EP_MEASURE: 'EVO_POP_REF_PERIOD_RT', SEX: '_T', AGE: '_T' })
    const meres = await melodi('DS_NAISSANCES_FECONDITE_SERIES', { ...annuel, GEO: 'FRANCE-FM', EC_MEASURE: 'AVERAGE_MOTHER' })
    return { questions: construirePopulation(prenoms, naissances, deces, evolutions, meres), documents: { prenoms } }
  },
}
