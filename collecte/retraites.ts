import * as tableur from '@e965/xlsx'
import { pieceJointe } from './drees.ts'

const FEUILLE = 'A-Cadrage'
const TOUS_REGIMES = '0000'
/** Droits acquis en travaillant, sans la pension de réversion. */
const DROIT_DIRECT = 'ddir'

/** Ceux qui vivent à l'étranger ont souvent eu une courte carrière en France : la Drees les met à part. */
const RESIDENTS = 'France'

export interface Retraite {
  annee: string
  /** Pension brute moyenne par mois, en euros de l'année. */
  femmes: number
  hommes: number
}

type LigneRetraite = Record<string, string | number | boolean | undefined>

export function lireRetraites(classeur: Buffer): Retraite[] {
  const feuille = tableur.read(classeur, { type: 'buffer', sheets: [FEUILLE] }).Sheets[FEUILLE]
  if (!feuille) throw new Error(`retraites : feuille ${FEUILLE} absente`)
  const lignes = tableur.utils.sheet_to_json<LigneRetraite>(feuille).filter((l) =>
    String(l.CC).padStart(4, '0') === TOUS_REGIMES && l.Champ === DROIT_DIRECT && l.Resid === RESIDENTS && l.Liq === 'Ensemble' && l['PlusRécent'] === true)
  const lire = (annee: string, sexe: string) => {
    const trouvees = lignes.filter((l) => String(l['Année']) === annee && l.Sexe === sexe)
    const montant = trouvees[0]?.m1
    if (trouvees.length !== 1 || typeof montant !== 'number') throw new Error(`retraites : ${trouvees.length} lignes pour ${sexe} en ${annee}`)
    return montant
  }
  const annees = [...new Set(lignes.map((l) => String(l['Année'])))].sort()
  if (!annees.length) throw new Error('retraites : aucune ligne tous régimes')
  return annees.map((annee) => ({ annee, femmes: lire(annee, 'Femmes'), hommes: lire(annee, 'Hommes') }))
}

export async function telechargerRetraites(): Promise<Retraite[]> {
  const reponse = await pieceJointe('donnes_eacr', /^(\d+)_eacr_diffusee_part_1_/, 'retraites', 120_000)
  return lireRetraites(Buffer.from(await reponse.arrayBuffer()))
}
