import { corps, fichierDatagouv, lignesCsv } from './datagouv.ts'

export const CATNAT = '6a5e184acb4c14a07ce07f65'
const QUOI = 'catastrophes naturelles'
const DELAI = 120_000
/** Le fichier commence directement par des données : ses colonnes, dans l'ordre. */
const COLONNES = ['id', 'code', 'nom', 'epci', 'nom_epci', 'departement', 'nom_departement', 'region', 'c9', 'c10', 'c11', 'c12', 'type', 'debut', 'fin', 'arrete']

/** « Retrait-gonflement des argiles » : le sol qui bouge pendant une sécheresse, souvent inscrit sous les deux noms. */
const TYPES: Record<string, string> = {
  Inondations: 'Inondation', Sécheresse: 'Sécheresse', 'Retrait-gonflement des argiles': 'Sécheresse', 'Mouvements de terrain': 'Mouvement de terrain',
  'Cyclones / Tempêtes': 'Cyclone ou tempête', 'Grêle / neige': 'Grêle ou neige', Avalanche: 'Avalanche', Divers: 'Autre',
}
/** Deux tempêtes reconnues d'un coup dans des milliers de communes, chaque fois sous deux causes : comptées à part, une fois. */
export const TEMPETES = [
  { type: 'Tempête de 1982', nom: 'novembre 1982', du: '1982-11-06', au: '1982-11-06' },
  { type: 'Tempête de 1999', nom: 'décembre 1999', du: '1999-12-24', au: '1999-12-31' },
]

export interface Reconnaissances {
  /** Clé : code de la commune. Un événement inscrit sous deux causes compte dans chaque type, mais une fois dans `evenements`. */
  communes: Map<string, { nom: string; departement: string; types: Record<string, number>; evenements: number; derniere: string }>
  /** Mois du dernier arrêté du fichier. */
  jusqua: string
}

export async function compterCatastrophes(flux: AsyncIterable<Uint8Array>): Promise<Reconnaissances> {
  const communes: Reconnaissances['communes'] = new Map()
  const vues = new Set<string>()
  let jusqua = ''
  const lignes = lignesCsv(flux, { colonnes: ['code', 'nom', 'departement', 'type', 'debut', 'fin', 'arrete'], quoi: QUOI, separateur: ';', sansEntete: COLONNES, guillemetsSimples: true })
  for await (const l of lignes) {
    const { code, nom, departement, type: brut, debut, fin, arrete } = l as Record<'code' | 'nom' | 'departement' | 'type' | 'debut' | 'fin' | 'arrete', string>
    let type = TYPES[brut]
    if (!type) throw new Error(`${QUOI} : type « ${brut} » inconnu`)
    if (arrete.slice(0, 7) > jusqua) jusqua = arrete.slice(0, 7)
    const [du, au] = [debut.slice(0, 10), fin.slice(0, 10)]
    const tempete = TEMPETES.find((t) => du >= t.du && du <= t.au)
    if (tempete) type = tempete.type
    const evenement = `${code} ${tempete?.type ?? `${du} ${au}`}`
    const cle = `${evenement} ${type}`
    if (vues.has(cle)) continue
    const commune = communes.get(code) ?? { nom, departement, types: {}, evenements: 0, derniere: '' }
    if (!vues.has(evenement)) commune.evenements++
    vues.add(evenement).add(cle)
    communes.set(code, commune)
    commune.types[type] = (commune.types[type] ?? 0) + 1
    if (du.slice(0, 4) > commune.derniere) commune.derniere = du.slice(0, 4)
  }
  return { communes, jusqua }
}

export const telechargerCatastrophes = async (): Promise<Reconnaissances> => compterCatastrophes(corps(await fichierDatagouv(CATNAT, /^catnat\.csv$/, QUOI, DELAI), QUOI))
