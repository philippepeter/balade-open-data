import * as tableur from '@e965/xlsx'

export interface Impot {
  code: string
  foyers: number
  /** Impôt net total, en milliers d'euros. */
  impot: number
  imposes: number
}

const DEPARTEMENT = /\/departemental\/\d\w\w\.xls$/

/** Le fichier des revenus les plus récents parmi ceux du jeu data.gouv.fr. */
export function choisirFichier(jeu: unknown): { annee: number; url: string } {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; format: string; url: string }[] }
  const fichiers = resources.flatMap(({ title, format, url }) => {
    const annee = /revenus de (\d{4}) déclarés en \d{4} par collectivité/i.exec(title)?.[1]
    return annee && format === 'zip' ? [{ annee: Number(annee), url }] : []
  })
  if (!fichiers.length) throw new Error('IRCOM : aucun fichier par collectivité')
  return fichiers.reduce((a, b) => (b.annee > a.annee ? b : a))
}

/** Ligne « Total » d'une feuille départementale : code, nom, tranche, foyers, revenu, impôt, foyers imposés. */
export function foyersDe(lignes: unknown[][], fichier: string): Impot {
  const total = lignes.find((l) => l.includes('Total'))
  if (!total) throw new Error(`IRCOM : pas de total dans ${fichier}`)
  const [foyers, , impot, imposes] = total.slice(total.indexOf('Total') + 1)
  if (typeof foyers !== 'number' || typeof impot !== 'number' || typeof imposes !== 'number' || foyers <= 0) throw new Error(`IRCOM : total illisible dans ${fichier}`)
  return { code: String(total[0]).replace(/^(\d[\dAB])0$/, '$1'), foyers, impot, imposes }
}

export function lireIrcom(zip: Buffer): Impot[] {
  const archive = tableur.CFB.read(zip, { type: 'buffer' }) as { FullPaths: string[]; FileIndex: { content: Uint8Array }[] }
  return archive.FullPaths.flatMap((chemin, i) => {
    if (!DEPARTEMENT.test(chemin)) return []
    const classeur = tableur.read(archive.FileIndex[i]!.content, { type: 'buffer' })
    const feuille = classeur.Sheets[classeur.SheetNames[0]!]!
    return [foyersDe(tableur.utils.sheet_to_json<unknown[]>(feuille, { header: 1 }), chemin.split('/').at(-1)!)]
  })
}
