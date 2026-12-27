import { nombre } from '../../src/format.ts'
import type { Point, Question, Source } from '../../src/modele.ts'
import { nomPays } from '../../src/noms-pays.ts'
import { eurostat, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir } from '../organismes.ts'
import { arrondir, liste } from '../phrases.ts'
import { CHAPITRES, FAMILLES } from '../produits.ts'

const JEU = 'DS-059341'
const MONDE = 'WORLD'
const TOTAL = 'TOTAL'
const PAYS_MONTRES = 10
const MILLIARD = 1e9
/** Au-delà, un pays dont un sens manque fausserait le classement (en milliards d'euros). */
const NEGLIGEABLE = 1

const SOURCE: Source = {
  nom: 'Eurostat, commerce international de marchandises',
  url: 'https://ec.europa.eu/eurostat/databrowser/view/ds-059341/legacyMultiFreq/table?lang=fr',
  licence: 'réutilisation libre avec mention de la source',
}
const LIMITE = 'Marchandises seulement : les services et le tourisme ne sont pas comptés.'

interface Echange {
  x: string
  exports: number
  imports: number
}
/** Exportations et importations rapprochées, en milliards d'euros ; une ligne incomplète est écartée. */
function rapprocher(observations: Observation[], dimension: string): Echange[] {
  return [...Map.groupBy(observations, (o) => o.dims[dimension]!)].flatMap(([x, lignes]) => {
    const [imports, exports] = ['1', '2'].map((flow) => lignes.find((o) => o.dims.flow === flow)?.y)
    return typeof imports === 'number' && typeof exports === 'number' ? [{ x, exports: exports / MILLIARD, imports: imports / MILLIARD }] : []
  })
}
/** Lignes où un seul des deux sens est connu, avec sa valeur en milliards d'euros. */
const bancales = (observations: Observation[], dimension: string) =>
  [...Map.groupBy(observations, (o) => o.dims[dimension]!)].flatMap(([x, lignes]) => {
    const connus = lignes.filter((o) => o.y !== null)
    return connus.length === 1 ? [{ x, y: connus[0]!.y! / MILLIARD }] : []
  })
const enPoints = (echanges: Echange[]): Point[] =>
  echanges.flatMap((e) => [
    { x: e.x, y: arrondir(e.exports, 1), serie: 'Exportations' },
    { x: e.x, y: arrondir(e.imports, 1), serie: 'Importations' },
  ])

/** Années complètes : Eurostat laisse vide celle qui est en cours. */
const annuel = (solde: Observation[]) => rapprocher(solde, 'time').sort((a, b) => a.x.localeCompare(b.x))
function derniere(solde: Observation[]): Echange {
  const fin = annuel(solde).at(-1)
  if (!fin) throw new Error('commerce : aucune année complète')
  return fin
}

export function construireCommerce(partenaires: Observation[], produits: Observation[], solde: Observation[]): Question[] {
  const annees = annuel(solde)
  const fin = derniere(solde)
  const annee = fin.x
  const de = (observations: Observation[], quoi: string) => {
    const retenues = choisir(observations, { time: annee })
    if (!retenues.length) throw new Error(`commerce : ${quoi} absents en ${annee}`)
    return retenues
  }
  const commun = { theme: 'commerce' as const, source: SOURCE, periode: { debut: annee, fin: annee } }

  const parPays = de(partenaires, 'partenaires')
  const boiteux = bancales(parPays, 'partner').filter((p) => p.y > NEGLIGEABLE && nomPays(p.x))
  if (boiteux.length) throw new Error(`commerce : un seul sens connu pour ${liste(boiteux.map((p) => nomPays(p.x)!))}`)
  const pays = rapprocher(parPays, 'partner')
    .flatMap((e) => {
      const x = nomPays(e.x)
      return x ? [{ ...e, x }] : []
    })
    .sort((a, b) => b.exports + b.imports - a.exports - a.imports)
    .slice(0, PAYS_MONTRES)
  const [un, deux, trois] = pays

  const chapitres = rapprocher(de(produits, 'produits'), 'product')
  const ensemble = chapitres.find((e) => e.x === TOTAL)
  if (!ensemble) throw new Error('commerce : total des produits absent')
  const manque = FAMILLES.flatMap((f) => f.chapitres).filter((c) => !chapitres.some((e) => e.x === c))
  if (manque.length) throw new Error(`commerce : chapitres incomplets : ${manque.join(', ')}`)
  const somme = (lignes: Echange[], champ: 'exports' | 'imports') => lignes.reduce((s, e) => s + e[champ], 0)
  const familles = FAMILLES.map(({ nom, chapitres: codes }) => {
    const lignes = chapitres.filter((e) => codes.includes(e.x))
    return { x: nom, exports: somme(lignes, 'exports'), imports: somme(lignes, 'imports') }
  }).sort((a, b) => b.exports + b.imports - a.exports - a.imports)
  const autres = { x: 'Autres', exports: ensemble.exports - somme(familles, 'exports'), imports: ensemble.imports - somme(familles, 'imports') }
  const parEcart = [...familles].sort((a, b) => b.exports - b.imports - (a.exports - a.imports))
  const [fort, faible] = [parEcart[0]!, parEcart.at(-1)!]
  const ecart = (e: Echange) => e.exports - e.imports
  const lireEcart = (e: Echange) => `${ecart(e) < 0 ? 'déficit' : 'excédent'} de ${nombre(Math.abs(ecart(e)), 'Md€', 1)}`

  const signes = annees.map((e) => ecart(e) < 0)
  const depuis = signes.lastIndexOf(!signes.at(-1)) + 1
  const constance = depuis === 0 ? `C'est ainsi chaque année depuis ${annees[0]!.x}.` : `C'est ainsi chaque année depuis ${annees[depuis]!.x}.`

  return [
    {
      ...commun,
      id: 'commerce-partenaires',
      titre: 'Avec qui commerce-t-on ?',
      retenir: `Le premier partenaire en ${annee} : ${un!.x}, avec ${nombre(un!.exports, 'Md€', 1)} de ventes et ${nombre(un!.imports, 'Md€', 1)} d'achats. Ensuite : ${liste([deux!.x, trois!.x])}.`,
      graphique: { type: 'barres', unite: 'Md€', axeX: 'Pays', decimales: 1 },
      points: enPoints(pays),
      limite: `${LIMITE} Un produit qui transite par un port voisin peut être compté avec ce pays.`,
    },
    {
      ...commun,
      id: 'commerce-produits',
      titre: "Que vend et qu'achète la France ?",
      retenir: `En ${annee}, le meilleur résultat vient de « ${fort.x.toLowerCase()} », avec un ${lireEcart(fort)}. Le moins bon vient de « ${faible.x.toLowerCase()} », avec un ${lireEcart(faible)}.`,
      graphique: { type: 'barres', unite: 'Md€', axeX: 'Famille de produits', decimales: 1 },
      points: enPoints([...familles, autres]),
      limite: LIMITE,
    },
    {
      ...commun,
      id: 'commerce-solde',
      titre: "La France vend-elle plus qu'elle n'achète ?",
      retenir: `En ${annee}, la France a vendu pour ${nombre(fin.exports, 'Md€', 1)} de marchandises à l'étranger et en a acheté pour ${nombre(fin.imports, 'Md€', 1)}. C'est un ${lireEcart(fin)}. ${constance}`,
      graphique: { type: 'courbe', unite: 'Md€', axeX: 'Année', decimales: 1 },
      points: enPoints(annees),
      periode: { debut: annees[0]!.x, fin: annee },
      limite: `${LIMITE} Les montants ne sont pas corrigés de la hausse des prix.`,
    },
  ]
}

export const commerce: Collecteur = {
  nom: 'commerce',
  async collecter() {
    const commun = { freq: 'A', reporter: 'FR', indicators: 'VALUE_EUR' }
    const solde = await eurostat('comext', JEU, { ...commun, partner: MONDE, product: TOTAL })
    const time = derniere(solde).x
    const partenaires = await eurostat('comext', JEU, { ...commun, product: TOTAL, time })
    const produits = await eurostat('comext', JEU, { ...commun, partner: MONDE, time, product: [TOTAL, ...CHAPITRES] })
    return { questions: construireCommerce(partenaires, produits, solde) }
  },
}
