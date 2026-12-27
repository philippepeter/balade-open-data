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
/** Trois communes sur quatre reconnues d'un coup, à la fois pour inondation et mouvement de terrain. */
export const TEMPETE_1999 = 'Tempête de 1999'

export interface Reconnaissances {
  /** Clé : code de la commune. */
  communes: Map<string, { nom: string; departement: string; types: Record<string, number>; derniere: string }>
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
    let cle = `${code} ${type} ${du} ${au}`
    if (du >= '1999-12-24' && du <= '1999-12-31') {
      type = TEMPETE_1999
      cle = `${code} ${type}`
    }
    if (vues.has(cle)) continue
    vues.add(cle)
    const commune = communes.get(code) ?? { nom, departement, types: {}, derniere: '' }
    communes.set(code, commune)
    commune.types[type] = (commune.types[type] ?? 0) + 1
    if (du.slice(0, 4) > commune.derniere) commune.derniere = du.slice(0, 4)
  }
  return { communes, jusqua }
}

export const telechargerCatastrophes = async (): Promise<Reconnaissances> => compterCatastrophes(corps(await fichierDatagouv(CATNAT, /^catnat\.csv$/, QUOI, DELAI), QUOI))
