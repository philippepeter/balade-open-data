import * as tableur from '@e965/xlsx'
import { parse } from 'csv-parse/sync'
import { fichierDatagouv } from './datagouv.ts'
import { lireLignes, texte } from './lecteurs.ts'

const JEU = '64808a5811da153f1439914c'
const QUOI = 'trafic aérien'
/** Liaisons entre l'Hexagone et l'étranger. */
const INTERNATIONAL = 'MET_INTL'

export interface Avions {
  annee: string
  /** Passagers par pays, sous le nom du fichier. Les pays aux petites liaisons y sont regroupés : « AFRIQUE_AUTRE ». */
  pays: Record<string, number>
}

/** L'archive a un fichier par an depuis 1990 : on lit la dernière année entière. */
export function compterAvions(archive: Buffer): Avions {
  const { FullPaths, FileIndex } = tableur.CFB.read(archive, { type: 'buffer' }) as { FullPaths: string[]; FileIndex: { content: Uint8Array }[] }
  const annees = FullPaths.flatMap((chemin, i) => {
    const annee = /ASP_LSN_(\d{4})\.csv$/.exec(chemin)?.[1]
    return annee ? [{ annee, i }] : []
  }).sort((a, b) => b.annee.localeCompare(a.annee))
  for (const { annee, i } of annees) {
    const contenu = Buffer.from(FileIndex[i]!.content).toString('utf8')
    const lignes = lireLignes(parse(contenu, { bom: true, columns: true, delimiter: ';', skip_empty_lines: true }), ['ANMOIS', 'LSN_FSC', 'LSN_2', 'LSN_PAX'], QUOI)
    if (new Set(lignes.map((l) => l.ANMOIS)).size < 12) continue
    const pays: Record<string, number> = {}
    for (const l of lignes.filter((x) => x.LSN_FSC === INTERNATIONAL)) {
      const passagers = Number(texte(l, 'LSN_PAX').replace(',', '.'))
      if (!Number.isFinite(passagers)) throw new Error(`${QUOI} : « ${String(l.LSN_PAX)} » illisible`)
      const nom = texte(l, 'LSN_2')
      pays[nom] = (pays[nom] ?? 0) + passagers
    }
    return { annee, pays }
  }
  throw new Error(`${QUOI} : aucune année entière`)
}

export const telechargerAvions = async (): Promise<Avions> => compterAvions(Buffer.from(await (await fichierDatagouv(JEU, /^ASP_LSN_.*\.zip$/, QUOI)).arrayBuffer()))
