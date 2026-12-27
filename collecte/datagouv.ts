import { pipeline, Readable } from 'node:stream'
import { parse } from 'csv-parse'
import { parse as lireCsv } from 'csv-parse/sync'
import type { Source } from '../src/modele.ts'
import { LICENCE_ETAT } from './drees.ts'
import { lireLignes, texte, type Ligne } from './lecteurs.ts'
import { telecharger } from './moteur.ts'

/** L'adresse d'un fichier change à chaque mise à jour : on le retrouve par son titre ou la fin de son adresse. */
export function choisirFichier(jeu: unknown, motif: RegExp, quoi: string): string {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const trouves = resources.filter((r) => motif.test(r.title) || motif.test(r.url))
  if (!trouves.length) throw new Error(`${quoi} : fichier introuvable`)
  if (trouves.length > 1) throw new Error(`${quoi} : ${trouves.length} fichiers possibles`)
  return trouves[0]!.url
}

/** Un fichier par trimestre ou par an, daté dans son titre : le plus récent. */
export function choisirDernier(jeu: unknown, motif: RegExp, quoi: string): string {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const trouves = resources.filter((r) => motif.test(r.title))
  if (!trouves.length) throw new Error(`${quoi} : fichier introuvable`)
  return trouves.reduce((a, b) => (b.title > a.title ? b : a)).url
}

/** Un fichier par an, dont le titre ou l'adresse porte l'année : du plus ancien au plus récent. */
export function choisirParAnnee(jeu: unknown, motif: RegExp, quoi: string): { annee: string; url: string }[] {
  const { resources = [] } = (jeu ?? {}) as { resources?: { title: string; url: string }[] }
  const trouves = resources.flatMap(({ title, url }) => {
    const annee = (motif.exec(title) ?? motif.exec(url))?.[1]
    return annee ? [{ annee, url }] : []
  })
  if (!trouves.length) throw new Error(`${quoi} : fichier introuvable`)
  return trouves.sort((a, b) => a.annee.localeCompare(b.annee))
}

export async function dernierFichier(id: string, motif: RegExp, quoi: string, delai?: number): Promise<Response> {
  const jeu = await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${id}/`)).json()
  return telecharger(choisirDernier(jeu, motif, quoi), delai ? { delai } : {})
}

export async function fichierDatagouv(id: string, motif: RegExp, quoi: string, delai?: number): Promise<Response> {
  const jeu = await (await telecharger(`https://www.data.gouv.fr/api/1/datasets/${id}/`)).json()
  return telecharger(choisirFichier(jeu, motif, quoi), delai ? { delai } : {})
}

type Maille = 'departement' | 'commune'

/** Un indicateur du ministère de la Transition écologique : une ligne par an, par territoire et par catégorie. */
export function lireEcolab(csv: string, maille: Maille, champs: string[], quoi: string): Ligne[] {
  const [code, nom] = [`geocode_${maille}`, `libelle_${maille}`]
  const brutes = lireLignes(lireCsv(csv, { bom: true, columns: true, skip_empty_lines: true }), ['date_mesure', code, nom, ...champs], quoi)
  return brutes.map((l) => {
    const annee = /^(\d{4})-01-01/.exec(texte(l, 'date_mesure'))?.[1]
    if (!annee) throw new Error(`${quoi} : date illisible « ${String(l.date_mesure)} »`)
    return { annee, code: l[code], nom: l[nom], ...Object.fromEntries(champs.map((c) => [c, l[c]])) }
  })
}

export async function ecolab(id: string, maille: Maille, champs: string[], quoi: string): Promise<Ligne[]> {
  return lireEcolab(await (await fichierDatagouv(id, new RegExp(` - ${maille}$`), quoi)).text(), maille, champs, quoi)
}

export const jeuDatagouv = (id: string, nom: string): Source => ({ nom, url: `https://www.data.gouv.fr/datasets/${id}`, licence: LICENCE_ETAT })
/** Le ministère revoit certains de ses indicateurs, et le signale sur leur fiche. */
export const REVUE = ' Le ministère indique que cet indicateur est en cours de revue.'
export const jeuEcolab = (id: string, nom: string): Source => jeuDatagouv(id, `Ministère de la Transition écologique, ${nom}`)

interface OptionsCsv {
  /** Seules ces colonnes sont rendues. */
  colonnes: string[]
  quoi: string
  separateur?: ',' | ';' | '|'
  /** Noms des colonnes d'un fichier qui commence directement par des données. */
  sansEntete?: string[]
  /** Un fichier où les guillemets font partie du texte, au lieu d'entourer une case. */
  guillemetsSimples?: boolean
}

/** Lit au fil de l'eau : le fichier ne tient jamais en entier en mémoire. */
export async function* lignesCsv(flux: AsyncIterable<Uint8Array>, { colonnes, quoi, separateur = ',', sansEntete, guillemetsSimples = false }: OptionsCsv): AsyncGenerator<Record<string, string>> {
  let rangs: number[] | undefined
  let vide = true
  const lignes = pipeline(Readable.from(flux), parse({ bom: true, skip_empty_lines: true, delimiter: separateur, ...(guillemetsSimples && { quote: false }) }), () => {})
  for await (const ligne of lignes as AsyncIterable<string[]>) {
    if (!rangs) {
      const noms = sansEntete ?? ligne
      if (noms.length !== ligne.length) throw new Error(`${quoi} : ${ligne.length} colonnes au lieu de ${noms.length}`)
      rangs = colonnes.map((c) => noms.indexOf(c))
      const absente = colonnes.find((_, i) => rangs![i] === -1)
      if (absente) throw new Error(`${quoi} : colonne ${absente} absente`)
      if (!sansEntete) continue
    }
    vide = false
    yield Object.fromEntries(colonnes.map((c, i) => [c, ligne[rangs![i]!]!]))
  }
  if (vide) throw new Error(`${quoi} : fichier vide`)
}

/** Le contenu d'une réponse, à lire au fil de l'eau. */
export function corps({ body }: Response, quoi: string): AsyncIterable<Uint8Array> {
  if (!body) throw new Error(`${quoi} : fichier vide`)
  return body as unknown as AsyncIterable<Uint8Array>
}
