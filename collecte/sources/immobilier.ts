import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { parse } from 'csv-parse'
import { lireNombre, nombre } from '../../src/format.ts'
import type { Question, Source, Valeur } from '../../src/modele.ts'
import departements from '../departements.json' with { type: 'json' }
import { telecharger, type Collecteur } from '../moteur.ts'

export type LigneDvf = { code_geo: string; echelle_geo: string; annee_mois?: string } & Record<string, string>
type Comptage = { value: string; total: number }

const NOMS: Record<string, string> = departements
const FRANCE = 'France'
const RANGS = 10
const DEPARTEMENTS_MIN = 90

const DVF: Source = {
  nom: 'Statistiques DVF, data.gouv.fr (données DGFiP)',
  url: 'https://www.data.gouv.fr/datasets/statistiques-dvf',
  licence: 'Licence Ouverte 2.0',
}
const DPE: Source = {
  nom: 'DPE Logements existants, ADEME',
  url: 'https://data.ademe.fr/datasets/meg-83tjwtg8dyz4vv7h1dqe',
  licence: 'Licence Ouverte 2.0',
}
const LIMITE_DVF = "Les ventes d'Alsace, de Moselle et de Mayotte ne figurent pas dans ces données."

const estTerritoire = (l: LigneDvf) => l.echelle_geo === 'nation' || l.echelle_geo === 'departement'
const nomDe = (l: LigneDvf) => (l.echelle_geo === 'nation' ? FRANCE : NOMS[l.code_geo])

const trimestre = (mois: string) => `${mois.slice(0, 4)}-T${Math.ceil(Number(mois.slice(5)) / 3)}`
const lireTrimestre = (t: string) => `${t.endsWith('1') ? '1er' : t.at(-1) + 'e'} trimestre ${t.slice(0, 4)}`

/** Moyenne des médianes mensuelles, pondérée par le nombre de ventes. */
function prixMoyen(lignes: LigneDvf[]): Valeur {
  let somme = 0
  let ventes = 0
  for (const l of lignes) {
    const prix = lireNombre(l.med_prix_m2_apt_maison)
    const n = lireNombre(l.nb_ventes_apt_maison)
    if (prix === null || !n) continue
    somme += prix * n
    ventes += n
  }
  return ventes ? Math.round(somme / ventes) : null
}

/** Les écarts en cours de route, pour ne pas appeler « stable » un prix qui a fait l'aller-retour. */
function detours(prix: { t: string; y: number }[], avant: number, apres: number): string {
  const haut = prix.reduce((a, b) => (b.y > a.y ? b : a))
  const bas = prix.reduce((a, b) => (b.y < a.y ? b : a))
  const etapes = [
    ...(haut.y > 1.02 * Math.max(avant, apres) ? [{ ...haut, verbe: 'monté' }] : []),
    ...(bas.y < 0.98 * Math.min(avant, apres) ? [{ ...bas, verbe: 'descendu' }] : []),
  ].sort((a, b) => a.t.localeCompare(b.t))
  if (!etapes.length) return ''
  return ` Entre-temps, il est ${etapes.map((e) => `${e.verbe} à ${nombre(e.y, '€')} (${lireTrimestre(e.t)})`).join(', puis ')}.`
}

function evolution(mensuel: LigneDvf[]): Question {
  const lignes = mensuel.filter((l) => estTerritoire(l) && l.annee_mois)
  const mois = [...new Set(lignes.map((l) => l.annee_mois!))]
  const trimestres = [...Map.groupBy(mois, trimestre)].filter(([, m]) => m.length === 3).map(([t]) => t).sort()
  const parCle = Map.groupBy(lignes, (l) => `${nomDe(l)}|${trimestre(l.annee_mois!)}`)
  const prix = (territoire: string, t: string) => prixMoyen(parCle.get(`${territoire}|${t}`) ?? [])

  const dernier = trimestres.at(-1)
  const premier = trimestres.find((t) => t.slice(5) === dernier?.slice(5))
  if (!dernier || !premier) throw new Error('aucun trimestre complet')
  const [avant, apres] = [prix(FRANCE, premier), prix(FRANCE, dernier)]
  if (avant === null || apres === null) throw new Error('prix national absent')
  const variation = 100 * (apres / avant - 1)
  const trajet = trimestres.filter((t) => t >= premier).flatMap((t) => {
    const y = prix(FRANCE, t)
    return y === null ? [] : [{ t, y }]
  })
  const suite = detours(trajet, avant, apres)
  const bornes = `de ${nombre(avant, '€')} à ${nombre(apres, '€')}`
  const constat =
    Math.abs(variation) >= 0.5
      ? `a ${variation > 0 ? 'augmenté' : 'baissé'} de ${nombre(Math.abs(variation), '%', 1)}, ${bornes}`
      : suite
        ? `a retrouvé son niveau : ${nombre(avant, '€')}, puis ${nombre(apres, '€')}`
        : `est resté stable, ${bornes}`

  return {
    id: 'immobilier-evolution',
    theme: 'immobilier',
    titre: 'Comment les prix ont-ils évolué récemment ?',
    retenir: `Entre le ${lireTrimestre(premier)} et le ${lireTrimestre(dernier)}, le prix du m² en France ${constat}.${suite}`,
    graphique: { type: 'courbe', unite: '€/m²', axeX: 'Trimestre' },
    points: [FRANCE, ...Object.values(NOMS)].flatMap((territoire) => trimestres.map((x) => ({ x, y: prix(territoire, x), territoire }))),
    source: DVF,
    periode: { debut: trimestres[0]!, fin: dernier },
    limite: `${LIMITE_DVF} Chaque point est la moyenne des prix médians des trois mois, pondérée par les ventes.`,
  }
}

export function construireImmobilier(total: LigneDvf[], mensuel: LigneDvf[], dpe: Comptage[]): Question[] {
  const evolue = evolution(mensuel)
  const annees = { debut: evolue.periode.debut, fin: evolue.periode.fin }

  const classement = total
    .filter((l) => l.echelle_geo === 'departement')
    .map((l) => ({ x: nomDe(l)!, y: lireNombre(l.med_prix_m2_whole_apt_maison) }))
    .filter((p): p is { x: string; y: number } => p.y !== null)
    .sort((a, b) => b.y - a.y)
  if (classement.length < DEPARTEMENTS_MIN) throw new Error(`prix connus dans ${classement.length} départements seulement`)
  const extremes = classement.length > 2 * RANGS ? [...classement.slice(0, RANGS), ...classement.slice(-RANGS)] : classement
  const [cher, abordable] = [classement[0], classement.at(-1)]
  const nation = total.find((l) => l.echelle_geo === 'nation')
  const maison = lireNombre(nation?.med_prix_m2_whole_maison)
  const appartement = lireNombre(nation?.med_prix_m2_whole_appartement)
  if (!cher || !abordable || maison === null || appartement === null) throw new Error('prix DVF absents')

  const etiquettes = [...'ABCDEFG'].map((x) => {
    const n = dpe.find((d) => d.value === x)?.total
    if (!n) throw new Error(`étiquette énergie ${x} absente`)
    return { x, n }
  })
  const diagnostics = etiquettes.reduce((s, e) => s + e.n, 0)
  const passoires = etiquettes.filter((e) => 'FG'.includes(e.x)).reduce((s, e) => s + e.n, 0)

  return [
    {
      id: 'immobilier-plus-cher',
      theme: 'immobilier',
      titre: 'Où le mètre carré est-il le plus cher ?',
      retenir: `${cher.x} est le département le plus cher, avec un prix médian de ${nombre(cher.y, '€')} le m². C'est ${nombre(cher.y / abordable.y)} fois plus que le moins cher, ${abordable.x} (${nombre(abordable.y, '€')}).`,
      graphique: { type: 'barres', unite: '€/m²', axeX: 'Département', ...(extremes.length < classement.length && { coupure: RANGS }) },
      points: extremes,
      source: DVF,
      periode: annees,
      limite: `${LIMITE_DVF} Seuls les ${RANGS} départements les plus chers et les ${RANGS} moins chers sont montrés.`,
    },
    {
      id: 'immobilier-maison-appartement',
      theme: 'immobilier',
      titre: 'Maison ou appartement : quel écart de prix au m² ?',
      retenir: `Le m² médian coûte ${nombre(appartement, '€')} en appartement et ${nombre(maison, '€')} en maison. Les appartements se trouvent surtout dans les villes, où tout est plus cher.`,
      graphique: { type: 'barres', unite: '€/m²', axeX: 'Type de logement' },
      points: [{ x: 'Appartement', y: appartement }, { x: 'Maison', y: maison }],
      source: DVF,
      periode: annees,
      limite: LIMITE_DVF,
    },
    evolue,
    {
      id: 'immobilier-dpe',
      theme: 'immobilier',
      titre: 'Quelles étiquettes énergie ont les logements diagnostiqués ?',
      retenir: `${nombre((100 * passoires) / diagnostics, '%', 1)} des diagnostics classent le logement F ou G, les étiquettes des « passoires thermiques ».`,
      graphique: { type: 'barres', unite: '%', axeX: 'Étiquette énergie' },
      points: etiquettes.map(({ x, n }) => ({ x, y: Math.round((10_000 * n) / diagnostics) / 100 })),
      source: DPE,
      periode: { debut: '2021-07', fin: "aujourd'hui" },
      limite: 'Seuls les logements diagnostiqués depuis juillet 2021 sont comptés : ils ne représentent pas tout le parc.',
    },
  ]
}

const DELAI_LONG = 10 * 60_000

async function lireCsv(url: string): Promise<LigneDvf[]> {
  const reponse = await telecharger(url, { delai: DELAI_LONG })
  if (!reponse.body) throw new Error(`réponse vide pour ${url}`)
  const lignes: LigneDvf[] = []
  const flux = Readable.fromWeb(reponse.body as ReadableStream)
  const lecteur = parse({ columns: true })
  flux.on('error', (e) => lecteur.destroy(e))
  for await (const l of flux.pipe(lecteur)) if (estTerritoire(l)) lignes.push(l)
  return lignes
}

export const immobilier: Collecteur = {
  nom: 'immobilier',
  async collecter() {
    const dvf = 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf'
    const dpe = 'https://data.ademe.fr/data-fair/api/v1/datasets/meg-83tjwtg8dyz4vv7h1dqe/values_agg?field=etiquette_dpe&agg_size=10'
    const [total, mensuel, reponse] = await Promise.all([
      lireCsv(`${dvf}/stats_whole_period.csv`),
      lireCsv(`${dvf}/stats_dvf.csv`),
      telecharger(dpe),
    ])
    const { aggs } = (await reponse.json()) as { aggs: Comptage[] }
    return { questions: construireImmobilier(total, mensuel, aggs) }
  },
}
