import * as tableur from '@e965/xlsx'
import type { Mesure } from './lecteurs.ts'
import { telecharger } from './moteur.ts'

export type Tableau = unknown[][]

/** Seules les feuilles demandées sont lues : certains classeurs de l'Arcep sont énormes. */
export function lireFeuilles(classeur: Buffer, noms: string[]): Record<string, Tableau> {
  const { Sheets } = tableur.read(classeur, { type: 'buffer', sheets: noms })
  return Object.fromEntries(noms.map((nom) => {
    const feuille = Sheets[nom]
    if (!feuille) throw new Error(`Arcep : feuille « ${nom} » absente`)
    return [nom, tableur.utils.sheet_to_json<unknown[]>(feuille, { header: 1, defval: null })]
  }))
}

const mot = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** Les lignes qui portent ce libellé ; dans un bloc, la première après son titre. */
function trouver(feuille: Tableau, colonne: number, convient: (nom: string) => boolean, libelle: string, bloc?: string): unknown[] {
  const debut = bloc === undefined ? -1 : feuille.findIndex((l) => mot(l[colonne]) === bloc)
  if (bloc !== undefined && debut < 0) throw new Error(`Arcep : bloc « ${bloc} » absent`)
  const trouvees = feuille.slice(debut + 1).filter((l) => convient(mot(l[colonne])))
  if (!trouvees.length) throw new Error(`Arcep : « ${libelle} » absent`)
  if (bloc === undefined && trouvees.length > 1) throw new Error(`Arcep : « ${libelle} » présent ${trouvees.length} fois`)
  return trouvees[0]!
}

function lireSerie(entete: unknown[], ligne: unknown[], periode: (v: unknown) => string | null, libelle: string): Mesure[] {
  const points = entete.flatMap((v, i) => {
    const x = periode(v)
    const y = ligne[i]
    return x && typeof y === 'number' ? [{ x, y }] : []
  })
  if (!points.length) throw new Error(`Arcep : « ${libelle} » sans valeur`)
  const double = points.find((p, i) => points.findIndex((q) => q.x === p.x) !== i)
  if (double) throw new Error(`Arcep : « ${libelle} », ${double.x} en double`)
  return points.sort((a, b) => a.x.localeCompare(b.x))
}

/** Première ligne où des périodes se suivent : c'est l'en-tête. */
function entete(feuille: Tableau, periode: (v: unknown) => string | null): unknown[] {
  const trouve = feuille.find((l) => l.filter((v) => periode(v)).length >= 2)
  if (!trouve) throw new Error('Arcep : en-tête introuvable')
  return trouve
}

const annee = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 1990 && v < 2100 ? String(v) : null)
/** « 2012 T1 » ou « T1 2012 » */
const trimestre = (v: unknown) => {
  const lu = /^(\d{4}) T([1-4])$|^T([1-4]) (\d{4})$/.exec(mot(v))
  return lu ? `${lu[1] ?? lu[4]}-T${lu[2] ?? lu[3]}` : null
}

/** Observatoire annuel : libellés français en troisième colonne, une colonne par an. */
export const serieAnnuelle = (feuille: Tableau, libelle: string, bloc?: string): Mesure[] =>
  lireSerie(entete(feuille, annee), trouver(feuille, 2, (nom) => nom === libelle, libelle, bloc), annee, libelle)

/** Observatoire de la fibre : le libellé commence la ligne, parfois suivi d'une explication. */
export const serieTrimestrielle = (feuille: Tableau, libelle: string, bloc?: string): Mesure[] =>
  lireSerie(entete(feuille, trimestre), trouver(feuille, 0, (nom) => nom.startsWith(libelle), libelle, bloc), trimestre, libelle)

const ENQUETE = 'https://data.arcep.fr/mobile/mesures_qualite_arcep/last/Metropole/'

/** Le classeur porte l'année de l'enquête dans son nom. */
export function choisirEnquete(page: string): { annee: string; fichier: string } {
  const fichiers = [...page.matchAll(/href="((\d{4})_QoS_indicateurs_globaux\.xlsx)"/g)].map((m) => ({ annee: m[2]!, fichier: m[1]! }))
  if (!fichiers.length) throw new Error('enquête mobile : classeur introuvable')
  return fichiers.reduce((a, b) => (b.annee > a.annee ? b : a))
}

export async function enqueteMobile(): Promise<{ annee: string; classeur: Buffer }> {
  const { annee, fichier } = choisirEnquete(await (await telecharger(ENQUETE)).text())
  return { annee, classeur: Buffer.from(await (await telecharger(ENQUETE + fichier)).arrayBuffer()) }
}
