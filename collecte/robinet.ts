import { createGunzip } from 'node:zlib'
import { pipeline, Readable } from 'node:stream'
import { corps, lignesCsv } from './datagouv.ts'
import { telecharger } from './moteur.ts'

const FICHIER = 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/controle_sanitaire_eau/PLV.csv.gz'
const QUOI = 'eau du robinet'
/** 79 Mo compressés, 1,3 Go une fois ouverts : la lecture prend près d'une minute. */
const DELAI = 240_000

/** Prélèvements mesurés, puis ceux qui dépassent une limite. */
export type Mesures = [mesures: number, hors: number]
export type Prelevements = Record<string, {
  /** Nombre de prélèvements de janvier à décembre : une année en cours s'arrête avant la fin. */
  mois: number[]
  microbes: Mesures
  chimie: Mesures
  /** Chimie seule, par département. */
  departements: Record<string, Mesures>
}>

/** C : conforme. N : au-dessus d'une limite. D : conforme grâce à une dérogation. S ou vide : rien à mesurer. */
const LETTRES = new Set(['C', 'N', 'D', 'S', ''])

function ajouter(mesures: Mesures, lettre: string) {
  if (!LETTRES.has(lettre)) throw new Error(`${QUOI} : conformité « ${lettre} » inconnue`)
  if (lettre === 'S' || lettre === '') return
  mesures[0]++
  if (lettre === 'N') mesures[1]++
}

export async function compterPrelevements(flux: AsyncIterable<Uint8Array>): Promise<Prelevements> {
  const prelevements: Prelevements = {}
  // Le fichier répète un prélèvement pour chaque réseau qu'il concerne.
  const vus = new Set<string>()
  const colonnes = ['cddept', 'referenceprel', 'dateprel', 'plvconformitebacterio', 'plvconformitechimique']
  for await (const l of lignesCsv(flux, { colonnes, quoi: QUOI })) {
    const { cddept, referenceprel, dateprel, plvconformitebacterio: microbes, plvconformitechimique: chimie } = l as { cddept: string; referenceprel: string; dateprel: string; plvconformitebacterio: string; plvconformitechimique: string }
    if (vus.has(referenceprel)) continue
    vus.add(referenceprel)
    const annee = (prelevements[dateprel.slice(0, 4)] ??= { mois: Array<number>(12).fill(0), microbes: [0, 0], chimie: [0, 0], departements: {} })
    annee.mois[Number(dateprel.slice(5, 7)) - 1]!++
    ajouter(annee.microbes, microbes)
    ajouter(annee.chimie, chimie)
    ajouter((annee.departements[cddept.replace(/^0(?=..$)/, '')] ??= [0, 0]), chimie)
  }
  return prelevements
}

export async function telechargerPrelevements(): Promise<Prelevements> {
  const compresse = Readable.from(corps(await telecharger(FICHIER, { delai: DELAI }), QUOI))
  return compterPrelevements(pipeline(compresse, createGunzip(), () => {}))
}
