import { corps, fichierDatagouv, lignesCsv } from './datagouv.ts'

export const JEU_MONUMENTS = '5af120e5b595087cfabcde81'
/** Les seules colonnes lues : la base cite aussi des personnes, qui n'ont rien à faire ici. */
export const COLONNES_MONUMENTS = ['Typologie_du_dossier', 'Departement_format_numerique', 'COG_Insee_lors_de_la_protection', 'Date_de_la_derniere_mise_a_jour', 'Typologie_de_la_protection', 'Format_abrege_du_siecle_de_construction', 'Statut_juridique_de_l_edifice']

export interface Monuments {
  /** Année de la dernière mise à jour de la base. */
  annee: string
  total: number
  sansDate: number
  siecles: Map<string, number>
  /** Par code de département. */
  departements: Map<string, number>
  proprietaires: Map<string, number>
  /** Par code de commune, tel qu'au jour de la protection. */
  communes: Map<string, number>
}

const [PREHISTOIRE, ANTIQUITE, HAUT, RECENT] = ['Préhistoire', 'Antiquité', '6e au 11e siècle', '20e et 21e siècles']
export const PERIODES = [PREHISTOIRE, ANTIQUITE, HAUT, ...[12, 13, 14, 15, 16, 17, 18, 19].map((s) => `${s}e siècle`), RECENT]

/** La plus ancienne période citée ; null quand la base ne donne pas de siècle, undefined pour un libellé inconnu. */
export function siecleDe(datation: string): string | null | undefined {
  const premier = datation.split(';')[0]!.trim().replace(/^limite\s+/i, '')
  if (premier === '' || /^(moyen [aâ]ge|temps modernes)/i.test(premier)) return null
  if (/^(pr[ée]|proto)histoire/i.test(premier)) return PREHISTOIRE
  if (/^antiquité/i.test(premier)) return ANTIQUITE
  const siecle = Number(/^(\d{1,2}) ?(?:er|e|è|ème)? s\b/.exec(premier)?.[1])
  if (!siecle || siecle > 21) return undefined
  return siecle <= 5 ? ANTIQUITE : siecle <= 11 ? HAUT : siecle >= 20 ? RECENT : `${siecle}e siècle`
}

const PLUSIEURS = 'Plusieurs propriétaires'
const AUTRE = 'Autre ou inconnu'
const PROPRIETAIRES: [motif: RegExp, nom: string][] = [
  [/privée/, 'Particuliers et sociétés'],
  [/de l'État/, 'État'],
  [/commun/, 'Communes'],
  [/département|région/, 'Départements et régions'],
  [/association/, 'Associations'],
]
function proprietaireDe(statut: string): string {
  const noms = new Set(statut.replaceAll('’', "'").split(';').map((s) => s.trim()).filter(Boolean).map((s) => PROPRIETAIRES.find(([motif]) => motif.test(s))?.[1] ?? AUTRE))
  return noms.size > 1 ? PLUSIEURS : ([...noms][0] ?? AUTRE)
}

const INCONNUS_MAX = 0.01
const ajouter = (compte: Map<string, number>, cle: string) => compte.set(cle, (compte.get(cle) ?? 0) + 1)

export async function compterMonuments(lignes: AsyncIterable<Record<string, string>>): Promise<Monuments> {
  const m: Monuments = { annee: '', total: 0, sansDate: 0, siecles: new Map(PERIODES.map((p) => [p, 0])), departements: new Map(), proprietaires: new Map(), communes: new Map() }
  const inconnus: string[] = []
  for await (const l of lignes) {
    // Une notice de renvoi reprend un monument déjà compté.
    if (/renvoi/i.test(l.Typologie_du_dossier!) || !/\bMH\b/.test(l.Typologie_de_la_protection!)) continue
    m.total++
    const maj = l.Date_de_la_derniere_mise_a_jour!.slice(0, 4)
    if (maj > m.annee) m.annee = maj
    const siecle = siecleDe(l.Format_abrege_du_siecle_de_construction!)
    if (siecle) ajouter(m.siecles, siecle)
    else {
      m.sansDate++
      if (siecle === undefined) inconnus.push(l.Format_abrege_du_siecle_de_construction!)
    }
    ajouter(m.proprietaires, proprietaireDe(l.Statut_juridique_de_l_edifice!))
    // Un pont peut relier deux communes : la première citée suffit.
    const [departement, commune] = [l.Departement_format_numerique!.split(';')[0]!.trim(), l.COG_Insee_lors_de_la_protection!.split(';')[0]!.trim()]
    if (departement) ajouter(m.departements, departement)
    if (/^\d[\dAB]\d{3}$/.test(commune)) ajouter(m.communes, commune)
  }
  if (inconnus.length > INCONNUS_MAX * m.total) throw new Error(`monuments : ${inconnus.length} siècles inconnus, dont « ${inconnus[0]} »`)
  if (!/^\d{4}$/.test(m.annee)) throw new Error('monuments : aucune date de mise à jour')
  return m
}

/** La base pèse 100 Mo : elle est lue au fil de l'eau. */
export async function telechargerMonuments(): Promise<Monuments> {
  const reponse = await fichierDatagouv(JEU_MONUMENTS, /\/merimee\.csv$/, 'monuments', 300_000)
  return compterMonuments(lignesCsv(corps(reponse, 'monuments'), { colonnes: COLONNES_MONUMENTS, quoi: 'monuments', separateur: '|' }))
}
