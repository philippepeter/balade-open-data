import { gunzipSync } from 'node:zlib'
import { parse } from 'csv-parse/sync'
import { redemander, telecharger } from './moteur.ts'

const SITE = 'https://open-data-assurance-maladie.ameli.fr/medicaments/'
const JEU = 'https://www.data.gouv.fr/api/1/datasets/566e964188ee3875beaf0bf5/'

/** « 1.063.951.912,46 » : point pour les milliers, virgule pour les centimes. */
const MONTANT = /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/

export interface Medicament {
  /** Famille de la classification internationale ATC, au deuxième niveau : A10 pour le diabète. */
  code: string
  /** En euros. */
  rembourse: number
}

export function choisirAnnee(jeu: unknown): { annee: number; page: string } {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const pages = resources.flatMap(({ title, url }) => {
    const annee = /^(\d{4}) ATC2$/.exec(title)?.[1]
    return annee ? [{ annee: Number(annee), page: url }] : []
  })
  if (!pages.length) throw new Error('médicaments : aucune année')
  return pages.reduce((a, b) => (b.annee > a.annee ? b : a))
}

/** L'adresse contient un jeton qui change à chaque visite : on la lit dans la page. */
export function lienMedicaments(page: string, annee: number): string {
  const lien = [...page.matchAll(/href="\.?\/?(download_file\.php\?[^"]+)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&')).find((l) => l.endsWith(`/NB_${annee}_atc2.CSV.gz`))
  if (!lien) throw new Error(`médicaments ${annee} : fichier introuvable`)
  return SITE + lien
}

export function lireMedicaments(gz: Buffer): Medicament[] {
  const lignes = parse(gunzipSync(gz).toString('latin1'), { columns: true, delimiter: ';', skip_empty_lines: true, relax_column_count: true }) as Record<string, string>[]
  return lignes.map(({ ATC2: code, REM }) => {
    if (!code || !MONTANT.test(REM ?? '')) throw new Error(`médicaments : colonne REM illisible pour ${code}`)
    const rembourse = Number(REM!.replaceAll('.', '').replace(',', '.'))
    return { code, rembourse }
  })
}

export async function telechargerMedicaments(): Promise<{ annee: number; medicaments: Medicament[] }> {
  const { annee, page } = choisirAnnee(await (await telecharger(JEU)).json())
  const lien = await redemander(async () => (await telecharger(page)).text(), (html) => lienMedicaments(html, annee))
  return { annee, medicaments: lireMedicaments(Buffer.from(await (await telecharger(lien)).arrayBuffer())) }
}
